import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Send } from "lucide-react";

export function BankSubmissionDialog({
  bank,
  product,
  customer,
  disabled,
  onConfirm,
}: {
  bank: string;
  product: string;
  customer?: string;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setAuthorized(false);
      }}
    >
      <AlertDialogTrigger asChild>
        <Button type="button" variant="destructive" disabled={disabled}>
          <Send aria-hidden="true" /> Submeter proposta
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <AlertTriangle className="size-5 text-destructive" aria-hidden="true" />
            Confirmar envio real para {bank}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            A proposta de {product} será encaminhada ao banco com os dados e documentos da revisão
            vigente. Esta ação pode iniciar análise de crédito e gerar um registro bancário.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {customer && (
          <p className="rounded-lg bg-muted p-3 text-sm">
            <span className="font-medium">Titular:</span> {customer}
          </p>
        )}
        <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 size-4 accent-foreground"
            checked={authorized}
            onChange={(event) => setAuthorized(event.target.checked)}
          />
          <span>
            Confirmo que o cliente autorizou o envio e as consultas exigidas pela instituição,
            inclusive ao SCR quando aplicável.
          </span>
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            disabled={!authorized || disabled}
            onClick={() => {
              if (authorized && !disabled) onConfirm();
            }}
          >
            Confirmar submissão real
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
