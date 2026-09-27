// Create / edit a recruiter account (UML 3.2.6, sequence 3.3.4).
// Create shows a generated temporary password ONCE afterwards; edit changes
// name, email and company basics. The role is never chosen — the server sets
// it to Recruiter.

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useCreateRecruiter, useUpdateRecruiter } from "../../hooks/useUsers";
import { toast } from "../../stores/uiStore";
import { Button, Modal, TextField, humanizeError } from "../../components/ui";
import {
  createRecruiterSchema,
  type CreateRecruiterValues,
} from "../../lib/validation/formSchemas";
import { formatPhone, normalizePhone } from "../../lib/utils/format";
import type { User } from "../../types";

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

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isValid, isDirty },
  } = useForm<CreateRecruiterValues>({
    resolver: zodResolver(createRecruiterSchema),
    mode: "onChange",
    defaultValues: {
      name: recruiter?.name ?? "",
      email: recruiter?.email ?? "",
      company: recruiter?.company ?? "HireLens",
      designation: recruiter?.designation ?? "",
      phone: recruiter?.phone ? formatPhone(recruiter.phone) : "",
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const input = {
      name: values.name,
      email: values.email,
      company: values.company,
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
  });

  const busy = create.isPending || update.isPending;

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? `Edit ${recruiter?.name}` : "Create a recruiter account"}
      description={
        isEdit
          ? "Update their name, email or company basics."
          : "They'll be able to post jobs and manage their own pipelines."
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={onSubmit} disabled={!isValid || (isEdit && !isDirty)} loading={busy}>
            {isEdit ? "Save changes" : "Create account"}
          </Button>
        </>
      }
    >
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
          hint={isEdit ? undefined : "They log in with this email and a temporary password."}
          {...register("email")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Company"
            required
            error={errors.company?.message}
            {...register("company")}
          />
          <TextField
            label="Designation"
            placeholder="e.g. Talent Partner"
            error={errors.designation?.message}
            {...register("designation")}
          />
        </div>
        <TextField
          label="Mobile"
          inputMode="tel"
          placeholder="98765 43210"
          error={errors.phone?.message}
          hint="Optional — dashes, spaces or +91 are all fine."
          {...register("phone")}
        />
        {!isEdit && (
          <p className="text-xs text-[var(--ink-muted)]">
            The role is set to <strong>Recruiter</strong> automatically — roles are
            never chosen from a dropdown.
          </p>
        )}
      </form>
    </Modal>
  );
}
