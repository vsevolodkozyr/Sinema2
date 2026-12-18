"use client";

import { Controller, useForm } from "react-hook-form";
import { FieldSet } from "@/components/ui/field";
import { FormField } from "@/components/ui/FormField";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";

import { Button } from "@/components/ui/button";
import { PasswordInput } from "./PasswordInput";
import { useRouter } from "next/navigation";
import { authClient } from "@/features/auth/api/auth-client";
export interface LoginForm {
  email: string;
  password: string;
}
export function LoginForm({ bookingId, accountPath }: { bookingId?: number; accountPath?:string } = {}) {
  const router = useRouter();

  const {
    handleSubmit,
    formState: { errors, isSubmitting },
    control,
    setError,
    clearErrors,
  } = useForm<LoginForm>({
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (values: LoginForm) => {
    clearErrors("root");

    try {
      const { error } = await authClient.signIn.email({
        email: values.email.trim(),
        password: values.password,
      });

      if (error) {
        setError("root.server", {
          type: "server",
          message:
            error.status === 401
              ? "Invalid email or password."
              : error.status === 429
                ? "Too many attempts. Please try again later."
                : "Unable to log in. Please try again.",
        });

        return;
      }

      router.replace(bookingId ? `/checkout/${bookingId}` : accountPath || "/");
      router.refresh();
    } catch {
      setError("root.server", {
        type: "network",
        message: "Unable to connect. Please try again.",
      });
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className={`w-full`}>
      <FieldSet className="gap-2">
        <Controller
          control={control}
          name="email"
          rules={{
            required: "Email is required",
            pattern: {
              value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
              message: "Invalid email address",
            },
          }}
          render={({ field, fieldState }) => {
            return (
              <FormField
                label="Email"
                htmlFor="email"
                errorMessage={fieldState.error?.message}
                isValidationError={fieldState.invalid}
              >
                <InputGroup
                  hSize={"56"}
                  aria-disabled={field.disabled}
                  aria-invalid={fieldState.invalid}
                >
                  <InputGroupInput
                    id="email"
                    type={"email"}
                    placeholder="Enter your email"
                    {...field}
                  />
                </InputGroup>
              </FormField>
            );
          }}
        />
        <Controller
          control={control}
          name="password"
          rules={{
            required: "Password is required",
            minLength: {
              value: 8,
              message: "Password must be at least 8 characters",
            },
          }}
          render={({ field, fieldState }) => {
            return (
              <PasswordInput
                field={field}
                fieldState={fieldState}
                label="Password"
                placeholder="Enter your password"
                hideDescription
              />
            );
          }}
        />

        {errors.root?.server?.message && (
          <p role="alert" className="typo-label-s text-error-500">
            {errors.root.server.message}
          </p>
        )}

        <Button
          type="submit"
          size="xl-3"
          className="w-full mb-3"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Logging in..." : "Log in"}
        </Button>
      </FieldSet>
    </form>
  );
}
