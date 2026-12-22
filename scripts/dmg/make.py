#!/usr/bin/env python3
"""Makes Kalam's disk image on Linux, from an app that is already signed.

  python3 scripts/dmg/make.py release/mac-arm64/Kalam.app release/Kalam-2.0.0.dmg

Needs mkfs.hfsplus and fsck.hfsplus (hfsprogs), `pip install ds_store mac_alias pillow`, and the
hfsplus and dmg tools from https://github.com/mozilla/libdmg-hfsplus (their folder in $LIBDMG).
On a Mac, `npm run mac:package` makes one with Apple's own tools.
"""
import datetime as dt, os, plistlib, shutil, struct, subprocess as sp, sys, tempfile
from ds_store import DSStore
from mac_alias import Alias
from mac_alias.alias import ALIAS_EJECTABLE_DISK, ALIAS_KIND_FILE, TargetInfo, VolumeInfo
from PIL import Image

app, out = map(os.path.abspath, sys.argv[1:3]); here = os.path.dirname(os.path.abspath(__file__)); tools = os.environ.get('LIBDMG', '')
# Its version is in the name, so that it isn't mistaken for an older one that is still open.
NAME = 'Kalam ' + plistlib.load(open(os.path.join(app, 'Contents/Info.plist'), 'rb'))['CFBundleShortVersionString']
W, H, ICON = 660, 440, 116
hfs, dmg = [os.path.join(tools, p) if tools else os.path.basename(p) for p in ('hfs/hfsplus', 'dmg/dmg')]
run = lambda *a, **k: sp.run(a, check=True, stdout=sp.PIPE, stderr=sp.STDOUT, text=True, **k).stdout

class Volume:
    """Reads the catalogue of an HFS+ volume, to check what was written and to learn each file's number."""
    def __init__(self, path):
        self.f = open(path, 'rb'); self.f.seek(1024); h = self.f.read(512)
        assert h[:2] == b'H+'; self.block = struct.unpack('>I', h[40:44])[0]; self.made = struct.unpack('>I', h[16:20])[0]
        cat = h[272:352]; self.extents = [struct.unpack('>2I', cat[16 + i * 8:24 + i * 8]) for i in range(8)]
        self.data = b''.join(self.at(s, n) for s, n in self.extents if n); node = struct.unpack('>H', self.data[32:34])[0]; leaf = struct.unpack('>I', self.data[24:28])[0]
        self.names, self.items = {}, {}
        while leaf:
            b = self.data[leaf * node:(leaf + 1) * node]; count = struct.unpack('>H', b[10:12])[0]
            for i in range(count):
                o = struct.unpack('>H', b[node - 2 * (i + 1):node - 2 * i])[0]; k = struct.unpack('>H', b[o:o + 2])[0]; parent, n = struct.unpack('>IH', b[o + 2:o + 8]); name = b[o + 8:o + 8 + 2 * n].decode('utf-16-be'); r = b[o + 2 + k:]
                kind = struct.unpack('>H', r[:2])[0]
                if kind in (1, 2):
                    # Both kinds keep their number at 8, the date they were made at 12, and their permissions at 32.
                    cnid, made = struct.unpack('>2I', r[8:16]); mode = struct.unpack('>H', r[42:44])[0]
                    self.items[cnid] = dict(parent=parent, name=name, dir=kind == 1, mode=mode, made=made, type=r[48:52], size=0 if kind == 1 else struct.unpack('>Q', r[88:96])[0], ext=[] if kind == 1 else [struct.unpack('>2I', r[104 + j * 8:112 + j * 8]) for j in range(8)], flags=struct.unpack('>H', r[56:58])[0])
            leaf = struct.unpack('>I', b[:4])[0]
        self.paths = {self.path(c): c for c in self.items}
    def at(self, start, n): self.f.seek(start * self.block); return self.f.read(n * self.block)
    def path(self, c): i = self.items[c]; return '' if i['parent'] == 1 else self.path(i['parent']) + '/' + i['name'].replace('/', ':')
    def read(self, c): i = self.items[c]; return b''.join(self.at(s, n) for s, n in i['ext'] if n)[:i['size']]

EPOCH = dt.datetime(1904, 1, 1, tzinfo=dt.timezone.utc); when = lambda s: EPOCH + dt.timedelta(seconds=s)

def settings(path, picture, vol):
    """What Finder reads to lay the window out: its size, the picture behind it, and where the icons sit."""
    folder, file = vol.paths['/.background'], vol.paths['/.background/window.tiff']
    alias = Alias(volume=VolumeInfo(NAME, when(vol.made), b'H+', ALIAS_EJECTABLE_DISK, 0, b'\0\0'),
                  target=TargetInfo(ALIAS_KIND_FILE, 'window.tiff', folder, file, when(vol.items[file]['made']), b'\0\0\0\0', b'\0\0\0\0', -1, -1))
    alias.target.folder_name = '.background'; alias.target.cnid_path = [folder]; alias.target.carbon_path = f'{NAME}:.background:\0window.tiff'; alias.target.posix_path = '/.background/window.tiff'; alias.volume.posix_path = f'/Volumes/{NAME}'
    with DSStore.open(path, 'w+') as d:
        d['.']['vSrn'] = ('long', 1)
        d['.']['bwsp'] = dict(ShowStatusBar=False, ShowToolbar=False, ShowTabView=False, ShowPathbar=False, ShowSidebar=False, ContainerShowSidebar=False, PreviewPaneVisibility=False, SidebarWidth=0, WindowBounds='{{%d, %d}, {%d, %d}}' % (300, 220, W, H + 28))
        d['.']['icvp'] = dict(viewOptionsVersion=1, backgroundType=2, backgroundImageAlias=alias.to_bytes(), backgroundColorRed=.93, backgroundColorGreen=.71, backgroundColorBlue=.28, gridOffsetX=0., gridOffsetY=0., gridSpacing=100., arrangeBy='none', showIconPreview=False, showItemInfo=False, labelOnBottom=True, textSize=13., iconSize=float(ICON), scrollPositionX=0., scrollPositionY=0.)
        d['.']['icvl'] = ('type', b'icnv')
        d['Kalam.app']['Iloc'] = (164, 222); d['Applications']['Iloc'] = (W - 164, 222)
        for i, n in enumerate(('.background', '.VolumeIcon.icns', '.DS_Store', '.fseventsd', '.Trashes')): d[n]['Iloc'] = (120 + i * 120, 900)

with tempfile.TemporaryDirectory() as t:
    stage, image = os.path.join(t, 'stage'), os.path.join(t, 'kalam.hfs'); os.makedirs(os.path.join(stage, '.background'))
    run('npx', 'tsx', os.path.join(here, 'window.ts'), t, cwd=os.path.join(here, '../..'))
    # One picture for ordinary screens and one for Retina, in a single file.
    one, two = (Image.open(os.path.join(t, n)).convert('RGB') for n in ('window.png', 'window@2x.png')); one.encoderinfo = dict(dpi=(72, 72)); two.encoderinfo = dict(dpi=(144, 144))
    one.save(os.path.join(stage, '.background/window.tiff'), save_all=True, append_images=[two], compression='tiff_lzw', dpi=(72, 72))
    shutil.copytree(app, os.path.join(stage, 'Kalam.app'), symlinks=True); os.symlink('/Applications', os.path.join(stage, 'Applications')); shutil.copy(os.path.join(app, 'Contents/Resources/icon.icns'), os.path.join(stage, '.VolumeIcon.icns'))
    open(os.path.join(stage, '.DS_Store'), 'wb').write(b'\0' * 32768)
    size = sum(os.lstat(os.path.join(d, f)).st_size + 4096 for d, ds, fs in os.walk(stage) for f in fs + ds); mb = size // 2 ** 20 * 105 // 100 + 24
    def fill():
        with open(image, 'wb') as f: f.truncate(mb * 2 ** 20)
        run('mkfs.hfsplus', '-v', NAME, image); run(hfs, image, '--symlinks', 'clone_link', '--special-modes', 'no', 'addall', stage); run(hfs, image, 'attr', '/', 'C')
    fill(); settings(os.path.join(stage, '.DS_Store'), None, Volume(image)); first = {p: c for p, c in Volume(image).paths.items()}
    made = Volume(image).made; fill()
    vol = Volume(image); assert vol.paths == first, 'the files were numbered differently the second time'
    settings(os.path.join(stage, '.DS_Store'), None, vol); run(hfs, image, 'rm', '/.DS_Store'); run(hfs, image, 'add', os.path.join(stage, '.DS_Store'), '/.DS_Store')
    # Everything that went in must be there, unchanged, with the same permissions and links.
    vol = Volume(image); seen = 0
    for d, ds, fs in os.walk(stage):
        for f in fs + ds:
            p = os.path.join(d, f); s = os.lstat(p); i = vol.items[vol.paths['/' + os.path.relpath(p, stage)]]; seen += 1
            if os.path.islink(p): assert i['mode'] & 0o170000 == 0o120000 and vol.read(vol.paths['/' + os.path.relpath(p, stage)]).decode() == os.readlink(p), p
            else:
                assert i['mode'] & 0o111 == s.st_mode & 0o111, (p, oct(i['mode']), oct(s.st_mode))
                if f in fs: assert vol.read(vol.paths['/' + os.path.relpath(p, stage)]) == open(p, 'rb').read(), p
    assert seen == len(vol.items) - 1, (seen, len(vol.items))
    print(run('fsck.hfsplus', '-f', '-n', image).strip().splitlines()[-1]); print(seen, 'files, folders and links checked')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if os.path.exists(out): os.remove(out)
    run(dmg, '--compression', os.environ.get('SQUEEZE', 'zlib'), '--level', '9', 'build', image, out); print(out, round(os.path.getsize(out) / 2 ** 20, 1), 'MB')
