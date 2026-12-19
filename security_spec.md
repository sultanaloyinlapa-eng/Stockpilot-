# StockPilot Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A business workspace `/businesses/{businessId}` can only exist when `businessId == request.auth.uid`, `ownerId == request.auth.uid`, and `request.auth.token.email_verified == true`.
2. Listing `/businesses` is completely disallowed to prevent cross-tenant discovery of business names, phone numbers, or addresses (PII Isolation).
3. Every subcollection document under `/businesses/{businessId}/...` must have `ownerId == request.auth.uid` and `businessId == businessId`, and only the verified workspace owner (`request.auth.uid == businessId`) may `get`, `list`, `create`, `update`, or `delete` within that tenant.
4. All document IDs (`businessId`, `productId`, `saleId`, `itemId`, `movementId`, `expenseId`, `supplierId`, `purchaseId`, `paymentId`, `customerId`, `notificationId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
5. `createdAt` and `updatedAt` timestamps must equal `request.time`; `createdAt`, `ownerId`, and `businessId` are immutable on update.
6. Immutable ledger records (`stock_movements`, `sale_items`, `supplier_purchases`, `supplier_payments`, `customer_payments`) forbid client `update` and `delete`.
7. `sale_items` must reference a `saleId` that exists after the atomic write (`existsAfter`). `customer_payments` must reference an existing `customerId`. `supplier_purchases` and `supplier_payments` must reference an existing `supplierId`.
8. Non-negative bounds are enforced on `purchaseCost`, `sellingPrice`, `quantity`, `minStockLevel`, `totalAmount`, `totalCost`, `amountPaid`, `balanceDue`, `outstandingBalance`, `totalCredit`, `totalPaid`, `balanceOwed`, and strictly positive amounts on `expenses`, `customer_payments`, `supplier_payments`, and `sale_items.quantity`.
9. Sale `status` transitions from `credit` or `partial` cannot revert backwards once `paid` (Terminal State Locking).

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Business Read**: User B calls `get(/businesses/userA_uid)`.
2. **Unverified Email Write**: User with `email_verified: false` attempts `create` on `/businesses/{uid}/products/p1`.
3. **Business Enumeration**: Signed-in user calls `list(/businesses)`.
4. **Shadow Ghost Field on Product Create**: `{ ...validProduct, isAdmin: true }`.
5. **ID Poisoning**: Creating a product at `/businesses/{uid}/products/${'a'.repeat(140)}` or with spaces/slashes.
6. **Spoofed Owner ID**: Creating a product under `/businesses/userA/products/p2` with `ownerId: "userB"`.
7. **Forged Timestamp**: Creating an expense with `createdAt: new Date("2020-01-01")`.
8. **Negative Product Stock or Price**: Creating a product with `quantity: -5` or `sellingPrice: -100`.
9. **Immutable Ledger Tampering**: Calling `update` on `/businesses/{uid}/sale_items/item1` or `stock_movements/mov1`.
10. **Orphaned Sale Item**: Creating a `sale_item` with `saleId: "nonexistent_sale"` outside a batch that creates the sale.
11. **Oversized String Exhaustion**: Creating a product with `name: "x".repeat(200)` or `imageUrl: "x".repeat(70000)`.
12. **Terminal Paid Sale Reversal**: Updating a `sale` with `existing().status == "paid"` back to `status: "credit"`.
