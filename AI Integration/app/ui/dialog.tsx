import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  return (
    <D.Root open onOpenChange={close}>
      <D.Portal>
        <D.Overlay className="overlay" />
        <D.Content aria-describedby={undefined} className="modal panel">
          <D.Title>{title}</D.Title>
          <D.Close aria-label="Close">
            <X />
          </D.Close>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
