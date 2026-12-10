import mongoose from "mongoose";

const resetFields = {
  resetPasswordToken: { type: String, default: null, select: false },
  resetPasswordExpires: { type: Date, default: null, select: false },
};

const userSchema = mongoose.Schema(
  {
    email: { type: String, required: [true, "Email cannot be blank"], unique: true, lowercase: true, trim: true },
    password: { type: String, required: [true, "Password cannot be blank"] },
    ...resetFields,
  },
  { timestamps: true }
);

export const User = mongoose.model("User", userSchema);

const adminSchema = mongoose.Schema(
  {
    email: { type: String, required: [true, "Email cannot be blank"], unique: true, lowercase: true, trim: true },
    password: { type: String, required: [true, "Password cannot be blank"] },
    ...resetFields,
    status: { type: String, required: true, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" },
    role: { type: String, required: true, enum: ["ADMIN", "SUPER_ADMIN"], default: "ADMIN" },
  },
  { timestamps: true }
);

export const Admin = mongoose.model("Admin", adminSchema);
