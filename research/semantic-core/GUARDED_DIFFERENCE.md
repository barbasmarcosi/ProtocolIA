# Guarded relational integer difference

Extend the verified related effect with an optional comparison against
a persisted nonnegative bounded int32 field of the locked parent.
The incoming integer is nonnegative int32; result = supplied - parent value
if sufficient. Validation, parent lock/read, comparison, bounded selection,
integer effects and difference all execute in one database statement.
No floating point arithmetic in the successful transaction. HTTP errors
400/409 echo a finite numeric supplied value as refund when available;
nonnumeric input does not create a refund. This is a response convention
for simulated tender, NOT an external payment, settlement or refund
integration. No actual money is transferred, recorded or processed.
Authorization remains the proven target write + three read authorities.
Reject missing/partial compare binding, invalid bounds and response schema.
Plain decrement and increment SQL should remain unchanged.

Source: frozen coffee-acceptance.json UC6.success/exact/stock/payment/invalid.
New probe implements those five grouped scenarios on the generated API;
it does not run the original full-system acceptance program and is not an
instructor test. Exact change, numeric invalid/refund, missing, spoofing,
changed canonical price, authorization, concurrency, persistence and portable
Passport are tested. Candidate success response {change}; original R0
attempt also included message, but the original acceptance oracle checks
change. All other UC groups and browser acceptance remain open; no full
Coffee approval. No price editing endpoint, idempotency, migration, real
payment, or generalized arithmetic expression language. No new workflow family.
CI pending.
