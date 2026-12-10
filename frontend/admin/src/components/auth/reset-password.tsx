import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams, useNavigate } from "react-router";
import { toast } from "sonner";
import { apiClient } from "../../lib/api-client";

const ResetPassword = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token) return toast.error("This reset link is missing its token. Request a new link.");
    if (password.length < 12) return toast.error("Password must be at least 12 characters.");
    if (password !== confirmPassword) return toast.error("Passwords do not match.");
    setPending(true);
    try {
      const response = await apiClient.post("/api/auth/admin/resetPassword", { token, password });
      toast.success(response.data.message);
      navigate("/login");
    } catch (error: any) {
      toast.error(error?.response?.data?.message || "Unable to reset password.");
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="container mx-auto my-10 flex justify-center px-6">
      <form onSubmit={submit} className="w-full max-w-lg rounded-xl p-6 shadow-lg space-y-5">
        <h1 className="text-2xl font-bold text-center">Choose a new password</h1>
        <p className="text-sm text-center">Your reset link is valid for 15 minutes and can only be used once.</p>
        <input aria-label="New password" type="password" autoComplete="new-password" required minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (at least 12 characters)" className="w-full rounded-lg border p-3" />
        <input aria-label="Confirm new password" type="password" autoComplete="new-password" required minLength={12} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Confirm new password" className="w-full rounded-lg border p-3" />
        <button disabled={pending || !token} className="w-full rounded-lg bg-black p-3 text-white disabled:opacity-50">{pending ? "Updating..." : "Update password"}</button>
        <p className="text-center text-sm"><Link className="underline" to="/forgot-password">Request another reset link</Link></p>
      </form>
    </section>
  );
};

export default ResetPassword;
