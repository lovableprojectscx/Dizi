import React from "react";
import { useBlocker, useRouter } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface UseUnsavedChangesGuardOptions {
  /** Activa el bloqueo de navegación y el aviso `beforeunload` cuando es `true`. */
  isDirty: boolean;
  /** Título del diálogo de confirmación. */
  title?: string;
  /** Descripción del diálogo de confirmación. */
  description?: string;
  /** Clases opcionales para el AlertDialogContent (ej. z-index sobre portales). */
  contentClassName?: string;
}

function RouterNavigationBlocker({
  isDirty,
  title,
  description,
  contentClassName,
}: Required<Omit<UseUnsavedChangesGuardOptions, "contentClassName">> & {
  contentClassName?: string;
}) {
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => {
      if (!isDirty) return false;
      return current.pathname !== next.pathname;
    },
    enableBeforeUnload: () => isDirty,
    withResolver: true,
  });

  const isBlocked = blocker.status === "blocked";

  return (
    <AlertDialog
      open={isBlocked}
      onOpenChange={(open) => {
        if (!open && blocker.status === "blocked") {
          blocker.reset();
        }
      }}
    >
      <AlertDialogContent data-testid="unsaved-changes-dialog" className={contentClassName}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:gap-0">
          <AlertDialogCancel
            data-testid="unsaved-stay-btn"
            className="min-h-[44px]"
            onClick={() => {
              if (blocker.status === "blocked") {
                blocker.reset();
              }
            }}
          >
            Seguir editando
          </AlertDialogCancel>
          <AlertDialogAction
            data-testid="unsaved-leave-btn"
            className="min-h-[44px] bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={() => {
              if (blocker.status === "blocked") {
                blocker.proceed();
              }
            }}
          >
            Salir sin guardar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * Hook común para proteger pantallas editables del panel contra la pérdida accidental de cambios.
 * Combina `useBlocker` de TanStack Router (navegación interna) con `enableBeforeUnload`
 * (cerrar pestaña o recargar navegador) y tolera renderizados sin RouterProvider (tests SSR).
 */
export function useUnsavedChangesGuard({
  isDirty,
  title = "Tienes cambios sin guardar",
  description = "Tienes cambios sin guardar. ¿Salir sin guardar?",
  contentClassName,
}: UseUnsavedChangesGuardOptions): {
  unsavedDialog: React.ReactNode;
} {
  const router = useRouter({ warn: false });
  const hasRouterHistory = Boolean(router && (router as { history?: unknown }).history);

  const unsavedDialog = hasRouterHistory ? (
    <RouterNavigationBlocker
      isDirty={isDirty}
      title={title}
      description={description}
      contentClassName={contentClassName}
    />
  ) : null;

  return { unsavedDialog };
}
