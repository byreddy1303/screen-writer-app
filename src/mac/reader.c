// Lets the app call reader.swift. `read(json)` gives a promise, and the reading is done on another thread meanwhile.
#include <node_api.h>
#include <stdlib.h>

extern char *kalam_read(const char *ask);

typedef struct {
  napi_async_work work;
  napi_deferred promise;
  char *ask, *answer;
} Job;

static void run(napi_env env, void *data) {
  (void)env;
  Job *j = data;
  j->answer = kalam_read(j->ask);
}

static void done(napi_env env, napi_status status, void *data) {
  Job *j = data;
  napi_value v, words;
  if (status == napi_ok && j->answer && napi_create_string_utf8(env, j->answer, NAPI_AUTO_LENGTH, &v) == napi_ok) napi_resolve_deferred(env, j->promise, v);
  else {
    napi_create_string_utf8(env, "The handwriting could not be read.", NAPI_AUTO_LENGTH, &words);
    napi_create_error(env, NULL, words, &v);
    napi_reject_deferred(env, j->promise, v);
  }
  napi_delete_async_work(env, j->work);
  free(j->ask);
  free(j->answer);
  free(j);
}

static napi_value start(napi_env env, napi_callback_info info) {
  size_t n = 1, len = 0;
  napi_value arg, name, promise;
  Job *j;
  napi_get_cb_info(env, info, &n, &arg, NULL, NULL);
  if (n < 1 || napi_get_value_string_utf8(env, arg, NULL, 0, &len) != napi_ok) {
    napi_throw_type_error(env, NULL, "read() takes a string.");
    return NULL;
  }
  j = calloc(1, sizeof *j);
  if (j) j->ask = malloc(len + 1);
  if (!j || !j->ask) {
    free(j);
    napi_throw_error(env, NULL, "Out of memory.");
    return NULL;
  }
  napi_get_value_string_utf8(env, arg, j->ask, len + 1, &len);
  napi_create_promise(env, &j->promise, &promise);
  napi_create_string_utf8(env, "kalam_read", NAPI_AUTO_LENGTH, &name);
  napi_create_async_work(env, NULL, name, run, done, j, &j->work);
  napi_queue_async_work(env, j->work);
  return promise;
}

NAPI_MODULE_INIT() {
  napi_value read;
  napi_create_function(env, "read", NAPI_AUTO_LENGTH, start, NULL, &read);
  napi_set_named_property(env, exports, "read", read);
  return exports;
}
