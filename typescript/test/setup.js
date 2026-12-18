// The generated schema modules are not part of this repository; the tests resolve the GraphQL one to a stub.
const Module = require("module");
const path = require("path");

const stub = path.join(__dirname, "stubs", "graphql-schema.ts");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return request === "./graphql-schema" ? stub : resolve.call(this, request, ...rest);
};
