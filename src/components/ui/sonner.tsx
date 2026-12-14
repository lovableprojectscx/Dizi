import * as React from "react";
import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner> & {
  topOnMobile?: boolean;
};

const MOBILE_NAV_BREAKPOINT = 1024;

const Toaster = ({
  topOnMobile = false,
  position,
  offset,
  mobileOffset,
  ...props
}: ToasterProps) => {
  const [isMobileViewport, setIsMobileViewport] = React.useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < MOBILE_NAV_BREAKPOINT;
  });

  React.useEffect(() => {
    if (!topOnMobile) return;
    const mql = window.matchMedia(`(max-width: ${MOBILE_NAV_BREAKPOINT - 1}px)`);
    const update = () => setIsMobileViewport(window.innerWidth < MOBILE_NAV_BREAKPOINT);
    mql.addEventListener("change", update);
    update();
    return () => mql.removeEventListener("change", update);
  }, [topOnMobile]);

  const useTopMobile = topOnMobile && isMobileViewport;

  return (
    <Sonner
      className="toaster group"
      position={useTopMobile ? "top-center" : position}
      offset={useTopMobile ? { top: 12 } : offset}
      mobileOffset={useTopMobile ? { top: 12 } : mobileOffset}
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
