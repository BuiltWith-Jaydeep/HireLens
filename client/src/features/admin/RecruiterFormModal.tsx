// Create / edit a recruiter account of the admin's OWN company (UML 3.2.6,
// sequence 3.3.4). Create shows a generated temporary password ONCE
// afterwards; edit changes name, email, designation and mobile. The role and
// the company are never chosen — the server sets them.

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCreateRecruiter, useUpdateRecruiter } from "../../hooks/useUsers";
import { toast } from "../../stores/uiStore";
import { useSessionStore } from "../../stores/sessionStore";
import { Button, Modal, TextField, humanizeError } from "../../components/ui";
import {
  createRecruiterSchema,
  type CreateRecruiterValues,
} from "@shared/validation/formSchemas";
import { formatPhone, normalizePhone } from "../../lib/utils/format";
import type { User } from "@shared/types";
import { FormUx } from "../../components/ui/FormUx";
import { FORM_MODE, reportInvalid } from "../../lib/formUx";

interface RecruiterFormModalProps {
  /** Omit to create a new recruiter. */
  recruiter?: User;
  onClose: () => void;
  /** Create only: called with the one-time temporary password. */
  onCreated?: (user: User, temporaryPassword: string) => void;
}

export function RecruiterFormModal({ recruiter, onClose, onCreated }: RecruiterFormModalProps) {
  const create = useCreateRecruiter();
  const update = useUpdateRecruiter();
  const isEdit = Boolean(recruiter);
  const companyName = useSessionStore((s) => s.user?.company ?? "");
  const myDomain = useSessionStore((s) => s.user?.email.split("@")[1]?.toLowerCase() ?? "");

  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isDirty },
  } = useForm<CreateRecruiterValues>({
    resolver: zodResolver(createRecruiterSchema),
    ...FORM_MODE,
    defaultValues: {
      name: recruiter?.name ?? "",
      email: recruiter?.email ?? "",
      designation: recruiter?.designation ?? "",
      phone: recruiter?.phone ? formatPhone(recruiter.phone) : "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const input = {
      name: values.name,
      email: values.email,
      designation: values.designation,
      phone: normalizePhone(values.phone),
    };
    try {
      if (recruiter) {
        await update.mutateAsync({ id: recruiter.id, input });
        toast.success("Recruiter updated", `${values.name}'s details were saved.`);
        onClose();
      } else {
        const created = await create.mutateAsync(input);
        onCreated?.(created.user, created.temporaryPassword);
      }
    } catch (err) {
      const { message, action } = humanizeError(err);
      // A duplicate email belongs next to the field, not in a toast (Rule 6).
      if (message.toLowerCase().includes("email")) {
        setError("email", { message });
      } else {
        toast.error(message, action);
      }
    }
  }, reportInvalid);

  const busy = create.isPending || update.isPending;

  // Q-009: a soft note, never a block — contractors and outside hires are allowed.
  const typedDomain = (watch("email") ?? "").split("@")[1]?.trim().toLowerCase() ?? "";
  const otherDomain = typedDomain.includes(".") && myDomain && typedDomain !== myDomain ? typedDomain : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${recruiter?.name}` : "Create a recruiter account"}
      description={
        isEdit
          ? "Update their name, email, designation or mobile. A new email must be verified at their next login."
          : `They join ${companyName || "your company"} and can post jobs and manage their own pipelines.`
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={isEdit && !isDirty} loading={busy}>
            {isEdit ? "Save changes" : "Create account"}
          </Button>
        </>
      }
    >
      <FormUx errors={errors}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="Full name"
          required
          placeholder="e.g. Rajesh Nair"
          error={errors.name?.message}
          {...register("name")}
        />
        <TextField
          label="Work email"
          required
          type="email"
          placeholder="name@company.com"
          error={errors.email?.message}
          hint={
            otherDomain
              ? `This email is on ${otherDomain}, not ${myDomain}. That's fine for a contractor or an outside hire — just check it is right.`
              : isEdit
                ? undefined
                : "They log in with this email and a temporary password."
          }
          {...register("email")}
        />
        <TextField
          label="Designation"
          placeholder="e.g. Talent Partner"
          error={errors.designation?.message}
          {...register("designation")}
        />
        <TextField
          label="Mobile"
          numeric="phone"
          maxLength={20}
          placeholder="98765 43210"
          error={errors.phone?.message}
          hint="Optional — dashes, spaces or +91 are all fine."
          {...register("phone")}
        />
        {!isEdit && (
          <p className="text-xs text-[var(--ink-muted)]">
            The role is set to <strong>Recruiter</strong> and the company to{" "}
            <strong>{companyName || "your company"}</strong> automatically — neither is
            ever chosen from a dropdown. On first login they confirm their email with
            a code and choose their own password.
          </p>
        )}
      </form>
      </FormUx>
    </Modal>
  );
}
