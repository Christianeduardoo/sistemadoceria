import logoSrc from "@/assets/sofia-logo.png";
import { cn } from "@/lib/utils";

export function SofiaLogo({
  className,
  withWordmark = true,
}: {
  className?: string;
  withWordmark?: boolean;
}) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <img
        src={logoSrc}
        alt="Doce Sofia Confeitaria"
        width={36}
        height={36}
        className="h-9 w-9 object-contain"
      />
      {withWordmark && (
        <div className="leading-tight">
          <div className="font-display text-base font-semibold text-foreground">
            Doce Sofia
          </div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Confeitaria Artesanal
          </div>
        </div>
      )}
    </div>
  );
}
