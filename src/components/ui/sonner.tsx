import * as React from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const MOBILE_NAV_BREAKPOINT = 1024;

const Toaster = ({ ...props }: ToasterProps) => {
  const [isMobileViewport, setIsMobileViewport] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < MOBILE_NAV_BREAKPOINT;
  });

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_NAV_BREAKPOINT - 1}px)`);
    const update = () => setIsMobileViewport(window.innerWidth < MOBILE_NAV_BREAKPOINT);
    mql.addEventListener("change", update);
    update();
    return () => mql.removeEventListener("change", update);
  }, []);

  return (
    <Sonner
      className="toaster group"
      position={isMobileViewport ? "top-center" : "bottom-right"}
      offset={isMobileViewport ? { top: 12 } : undefined}
      mobileOffset={isMobileViewport ? { top: 12 } : undefined}
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
