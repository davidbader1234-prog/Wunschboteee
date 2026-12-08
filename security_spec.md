# Security Specification — WunschBote Firestore Rules

## 1. Data Invariants
1. **Gift Secrecy Invariant**: A wishlist owner (`wishlists/{wishlistId}.ownerId`) can read whether purchase activity occurred (`hasPurchaseActivity`), but CANNOT read `orders/{orderId}` or `orders/{orderId}/shipments/{shipmentId}` created by the gift buyer.
2. **Owner Authority Invariant**: Only the wishlist owner (`ownerId == request.auth.uid`) may add, edit, or delete `wishlists/{wishlistId}/items/{itemId}` or delete the wishlist.
3. **PII Isolation Invariant**: Recipient names, street addresses, postal codes, cities, and E-signatures live exclusively inside `/orders/{orderId}`, readable and writable only by `buyerId == request.auth.uid`.
4. **Master Gate Invariant**: Subcollections (`/wishlists/{wishlistId}/items/{itemId}` and `/orders/{orderId}/shipments/{shipmentId}`) verify parent document existence and ownership via `exists()` / `get()`.
5. **Immutable Identity & Server Time Invariant**: `ownerId`, `buyerId`, `wishlistId`, `orderId`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Unauthenticated read of `/wishlists/{wishlistId}` -> `PERMISSION_DENIED`
2. Unauthenticated write to `/wishlists/{wishlistId}` -> `PERMISSION_DENIED`
3. Shadow field injection (`isAdmin: true`) on `/wishlists/{wishlistId}` create -> `PERMISSION_DENIED`
4. Identity spoofing (`ownerId: "victim_uid"`) on `/wishlists/{wishlistId}` create -> `PERMISSION_DENIED`
5. ID poisoning (`wishlistId` > 128 chars or containing `$` / `/`) -> `PERMISSION_DENIED`
6. Unverified email user writing `/wishlists/{wishlistId}` (`email_verified: false`) -> `PERMISSION_DENIED`
7. Wishlist owner trying to read buyer's `/orders/{orderId}` -> `PERMISSION_DENIED`
8. Blanket list query on `/orders` without `where('buyerId', '==', uid)` -> `PERMISSION_DENIED`
9. Buyer trying to mutate `title` or `ownerId` during `hasPurchaseActivity` update -> `PERMISSION_DENIED`
10. Non-owner trying to delete `/wishlists/{wishlistId}/items/{itemId}` -> `PERMISSION_DENIED`
11. Client timestamp spoofing (`createdAt != request.time`) on `/orders/{orderId}` -> `PERMISSION_DENIED`
12. Oversized array (`itemTitles.size() > 25`) or invalid status enum on `/orders/{orderId}/shipments/{shipmentId}` -> `PERMISSION_DENIED`
