import { useMutation, useQuery } from "@tanstack/react-query";
import { apiClient } from "../api-client";
import { toast } from "sonner";
import { GenerateTransactionReferencePayloadProps } from "../types";

export const useGetCheckoutConfig = () => {
  return useQuery({
    queryKey: ["checkout-config"],
    queryFn: () => apiClient.get("/api/checkout-config").then((res) => res.data),
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });
};

export const useGenerateTransactionReference = () => {
  return useMutation({
    mutationFn: (payload: GenerateTransactionReferencePayloadProps) =>
      apiClient.post("/api/auth/initilizeTransaction", payload),
    onSuccess: () => toast.success("Payment session created"),
    onError: (error: any) => {
      toast.error(error?.response?.data?.message || "Unable to start checkout");
    },
  });
};

export const useVerifyTransaction = (reference: string | null) => {
  return useQuery({
    queryKey: ["verify-transaction", reference],
    queryFn: () =>
      apiClient
        .get(`/api/auth/verifyTransaction/${encodeURIComponent(reference as string)}`)
        .then((res) => res.data),
    enabled: !!reference,
    retry: 2,
    refetchInterval: (query) =>
      query.state.data?.status === "pending" ? 3000 : false,
  });
};
