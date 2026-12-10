# 🛍️ shop.co — Ecommerce Store

**shop.co** is an ecommerce application 

---

## 🔗 Live Applications

- **Client Application**: [https://shop-co-ecommerce-store.vercel.app](https://shop-co-ecommerce-store.vercel.app)  
  For browsing products, managing carts, making purchasees and viewing orders.

- **Admin Application**: [https://shop-co-ecommerce-store-admin.vercel.app](https://shop-co-ecommerce-store-admin.vercel.app)  
  For managing inventory & transactions.

- **Swagger API Documentation**: [https://shopco-ecommerce-store-production.up.railway.app/api-docs](https://shopco-ecommerce-store-production.up.railway.app/api-docs)

---

## 🧱 Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, React Query, Zustand
- **Backend**: Node.js, Express.js, MongoDB, Mongoose, and Node Mailer
- **Payments**: Paystack
- **Deployment**: Vercel & Railway

---

### Account security and password resets

- Password reset links are sent by email; passwords are never emailed in plain text.
- Reset tokens are stored as SHA-256 hashes, expire after 15 minutes, and can be used only once.
- Configure `CLIENT_APP_URL` and `ADMIN_APP_URL` to the public storefront and admin origins. These URLs are used to build the reset links.
- Configure `EMAIL`, `PASSWORD`, and optionally `MAIL_FROM` for SMTP delivery. Use an email-provider app password or SMTP credential, not your normal mailbox password.

### Checkout and payment configuration

- Checkout prices are recalculated from MongoDB product records; the browser-supplied product prices are never trusted.
- Set `PAYSTACK_CURRENCY` to the currency enabled for your Paystack account.
- Set `CHECKOUT_EXCHANGE_RATE` to the current number of Paystack currency units per one storefront USD. The sample value is only a placeholder and must be checked before accepting real payments.
- `DELIVERY_CHARGE` is configured in storefront USD.
- Payment confirmation and stock deduction use MongoDB transactions. Use MongoDB Atlas or another replica-set/sharded MongoDB deployment; a standalone MongoDB server does not support this operation.
- Paystack webhooks must point to `/webhook/paystack`. The server verifies the webhook signature and independently verifies the transaction with Paystack before marking an order paid.
- If payment succeeds but stock is insufficient, the order is marked `PAID_REQUIRES_REVIEW` rather than silently overselling inventory.

## ⚙️ Features

### Backend Application 
- Secure login and access control for both clients and admins.
- CRUD (Create, Read, Update, Delete) API endpoints for managing product inventory.
- Endpoints for creating and retrieving product reviews.
- Endpoints to access payment details.
- Integration with Paystack for processing payments, including webhook support for real-time updates.
- Endpoint for newsletter subscription.

### Client Application
- Browse products with filters
- Add to cart and checkout
- Secure login and signup
- Reset password
- Payment integration via Paystack
- View ordered items
- Newsletter subscription

### Admin Application
- Secure login and signup
- Reset password
- User Management
- Product and inventory management
- Transaction management

---
