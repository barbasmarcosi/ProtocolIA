# Controlled extensions (F3)

An extension is a pure typed calculation that the contract language does not
offer, computed by trusted code the owner provides. It is never native
generation, and the Passport and `protocolia-build.json` say so.

## Declaring one

```typespec
model Digits { @minLength(12) @maxLength(12) @pattern("^[0-9]{12}$") digits: string; }
model CheckedCode { @minLength(13) @maxLength(13) code: string; @minValue(0) @maxValue(9) checkDigit: int32; }
@route("/api/labels/check-digit") @post @behavior("compute", "Label") @extension("ean13-check", "1.0") @capability("labels.write")
op checkDigit(@body input: Digits): CheckedCode | Invalid | Unauthorized | Forbidden | Refused;
```

- POST with a body of 1–8 scalars (string with a maximum length, int32 with
  both bounds, boolean or enum; optional allowed) answering 1–8 required
  scalars, with 200/400/401/403/422, under a granted (never public) capability.
- Name: lower-case words joined by single hyphens. Version: `major.minor`.

## Providing the implementation

In the contract project, beside `contracts/`:

```
extensions/protocolia-extensions.json   {"version":1,"extensions":[{"name","version","signature"}]}
extensions/nestjs/<name>.mjs            export name, version, compute(input)
extensions/modular-spring/<Pascal>.java package protocolia.extensions; public static final String NAME, VERSION;
                                        public static Map<String,Object> compute(Map<String,Object> input)
```

The signature is the SHA-256 of the declaration (`extensionSignature` in
`packages/adapters/extension.mjs`). Registering it is the owner's statement
that the implementation was reviewed for exactly that declaration.

The implementation refuses an input by throwing an error with `refusal: true`
(NestJS) or an `IllegalArgumentException` (Spring): the caller gets 422 with
its message (up to 200 characters). Any other failure, or an answer outside
the declared output, is a 500 and nothing is returned from it.

## What the build and the runtime guarantee

- The build refuses a declared extension without a registry entry, an entry
  at another version or for another declaration (signature), a missing
  implementation for the target, a Java class outside
  `protocolia.extensions`, and a registry entry nothing declares.
- The runtime loads each implementation once at startup and refuses to start
  when its name or version differs.
- The generated layer checks the capability, the declared input before the
  call and the declared output after it. The implementation receives only the
  input values: no database handle, no request, no identity. Authorization,
  validation and every F2 rule stay in generated code.
- Regeneration and `evolve` copy the implementations from the contract
  project and keep every other owner file in the application's `extensions/`;
  an implementation edited only in the application stops the evolution.
- Changing the declaration is a breaking operation change, refused by
  `evolve`, and needs a new registry entry for a fresh build.

## Trust limit

Extension code runs in the application process with the owner's trust. No
sandbox, time limit or isolation is claimed. External I/O is out of scope for
this interface: a calculation must not call other systems.

Witness: `examples/vnext/product-labels` (EAN-13 check digit), probes
`scripts/vnext/probe-product-labels-http.mjs` and
`scripts/vnext/probe-product-labels-evolution.mjs`, unit test
`tests/vnext/f3-extension.test.mjs`.
