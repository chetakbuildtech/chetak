# How the data is related

MongoDB does not enforce links, so the API does: every link is checked to exist in the same company before saving, and linked records cannot be deleted.
Run `npm run check-data` in `apps/web` to verify a database.

```mermaid
erDiagram
  TENANT ||--o{ USER : has
  TENANT ||--o{ CUSTOMER : has
  TENANT ||--o{ VENDOR : has
  TENANT ||--o{ ITEM : has
  TENANT ||--o{ WAREHOUSE : has
  CUSTOMER ||--o{ DEAL : "has"
  CUSTOMER ||--o{ FOLLOWUP : "has"
  DEAL ||--o{ FOLLOWUP : "has"
  USER ||--o{ DEAL : owns
  USER ||--o{ FOLLOWUP : owns
  CUSTOMER ||--o{ DOCUMENT : "quotation, proforma, invoice"
  VENDOR ||--o{ DOCUMENT : "purchase order"
  DEAL ||--o{ DOCUMENT : "quoted by"
  DOCUMENT ||--o{ DOCUMENT : "converted into"
  DOCUMENT ||--o{ PAYMENT : "invoice payments"
  DOCUMENT ||--o{ STOCKMOVE : "receipt or dispatch"
  ITEM ||--o{ STOCKMOVE : moves
  WAREHOUSE ||--o{ STOCKMOVE : at
  ITEM ||--o{ BALANCE : "on hand"
  WAREHOUSE ||--o{ BALANCE : holds
```

Every collection except `tenants` carries `tenantId`. Document lines are stored inside the document; customer contacts inside the customer.
Sign-in and system collections: `sessions`, `audit`, `limits`, `counters` (document numbers), `files` (only when Blob is not configured).

## Automatic effects
| When | Then |
|---|---|
| Quotation saved for a new or contacted deal | Deal moves to Quoted |
| That quotation is accepted | Deal moves to Won |
| Purchase order goods received | Stock goes up in the chosen warehouse |
| Invoice goods dispatched | Stock goes down in the chosen warehouse |
| Payment recorded or removed | Invoice paid amount and status update |
