'use client';

import type { ReactNode } from 'react';
import { ActionBottomSheet } from '@/components/common/ActionBottomSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
}

/**
 * Admin workspace modal backed by the shared ActionBottomSheet primitive.
 * Renders as a thumb-friendly bottom sheet on mobile and expands cleanly on desktop.
 */
export function AdminWorkspaceDialog({
  open,
  onClose,
  title,
  subtitle,
  children,
}: Props) {
  return (
    <ActionBottomSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      className="sm:max-w-5xl"
      contentClassName="bg-canvas sm:p-6"
    >
      {children}
    </ActionBottomSheet>
  );
}
