// The generated schema modules are not part of this repository; the tests resolve them to stubs.
const Module = require("module");
const path = require("path");

const stubs = {
  "./graphql-schema": path.join(__dirname, "stubs", "graphql-schema.ts"),
  "./rest-schema": path.join(__dirname, "stubs", "rest-schema.ts"),
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return stubs[request] ?? resolve.call(this, request, ...rest);
};
