import mongoose from "mongoose";

const transactionSchema = mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    email: { type: String, required: [true, "email is required"] },
    reference: { type: String, required: [true, "reference is required"], unique: true, index: true },
    amount: { type: Number, required: [true, "amount is required"], min: 0 },
    currency: { type: String, default: "NGN" },
    paymentChannel: String,
    status: {
      type: String,
      enum: ["FAILED", "SUCCESSFUL", "PENDING", "AWAITING_PAYMENT", "PAID_REQUIRES_REVIEW"],
      required: [true, "status is required"],
    },
    transactionDate: Date,
    fees: Number,
    products: [
      {
        _id: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        name: { type: String, required: true },
        quantity: { type: Number, required: true, min: 1 },
        price: { type: Number, required: true, min: 0 },
      },
    ],
  },
  { timestamps: true }
);

const Transaction = mongoose.model("Transaction", transactionSchema);
export default Transaction;
