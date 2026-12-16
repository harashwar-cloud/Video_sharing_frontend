import React from 'react';
import { Dialog as AstryxDialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Layout, LayoutContent, LayoutFooter } from '@astryxdesign/core/Layout';

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  lightDismiss?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const WIDTH_BY_CLASS: Record<string, number> = {
  'max-w-sm': 384,
  'max-w-md': 448,
  'max-w-lg': 512,
  'max-w-xl': 576,
  'max-w-2xl': 672,
  'max-w-3xl': 768,
  'max-w-4xl': 896,
};

/**
 * Accessible modal dialog powered by Astryx Dialog + Layout + DialogHeader.
 * Uses top-layer showModal(), Esc close, light/dark surface tokens, and focus restoration.
 */
export const Dialog: React.FC<DialogProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  lightDismiss = true,
  children,
  footer,
}) => {
  const width = WIDTH_BY_CLASS[maxWidthClass] ?? 512;

  return (
    <AstryxDialog
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
      width={width}
      maxHeight="88dvh"
      padding={0}
      purpose={lightDismiss ? 'info' : 'form'}
    >
      <Layout
        defaultHasDividers
        header={
          <DialogHeader
            title={title}
            subtitle={subtitle}
            onOpenChange={(nextOpen) => {
              if (!nextOpen) onClose();
            }}
          />
        }
        content={<LayoutContent padding={5}>{children}</LayoutContent>}
        footer={footer ? <LayoutFooter hasDivider>{footer}</LayoutFooter> : undefined}
      />
    </AstryxDialog>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
}

/**
 * WAI-ARIA AlertDialog backed by @astryxdesign/core/AlertDialog.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  onCancel,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = true,
  busy = false,
}) => {
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
      title={title}
      description={description}
      actionLabel={confirmLabel}
      cancelLabel={cancelLabel}
      actionVariant={destructive ? 'destructive' : 'primary'}
      isActionLoading={busy}
      onAction={onConfirm}
    />
  );
};
