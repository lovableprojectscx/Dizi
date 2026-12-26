/**
 * @file register.tsx
 * @description Flujo de registro en 6 pantallas (slides) con vista previa en vivo (F53):
 * 1. Nombre del negocio → 2. Rubro (12 tarjetas) → 3. WhatsApp →
 * 4. Dos datos rápidos (ciudad opcional en Perú + cómo nos conociste) →
 * 5. Crea tu cuenta → 6. Celebración.
 * Conserva todas las reglas de F49 (invitaciones, referidos, plan pedido, origen, link y reintento)
 * y activa modo prueba automáticamente en dominios distintos de producción.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import {
  Briefcase,
  Cake,
  Camera,
  Compass,
  Eye,
  EyeOff,
  Flower2,
  Footprints,
  Gem,
  Gift,
  Lamp,
  MapPin,
  Rocket,
  Share2,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Users,
  Utensils,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { PhoneInput } from "@/components/PhoneInput";
import { CelebrationSlide } from "@/components/register/CelebrationSlide";
import { ChoiceCard } from "@/components/register/ChoiceCard";
import { PreviewHeaderStub, SlideShell } from "@/components/register/SlideShell";
import { CIUDADES } from "@/lib/ciudades";
import { trackCompleteRegistration, trackLead } from "@/lib/meta-pixel";
import { isPreviewTestMode } from "@/lib/register-preview";
import { classifyRegisterError } from "@/lib/register-errors";
import {
  INVALID_INVITE_MESSAGE,
  formatInviteDuration,
  getRegisterOfferCopy,
  type RegisterInviteState,
} from "@/lib/register-offer";
import { isNetworkError } from "@/lib/save-errors";
import { RUBROS, getRubroDefaults } from "@/lib/rubros";
import { logFunnelStep, rememberFunnelSource, type FunnelStep } from "@/lib/signup-funnel";
import {
  SIGNUP_SOURCES,
  SIGNUP_SOURCE_LABELS,
  extractSignupUtmFromSearch,
  resolveAvailableStoreSlug,
  slugifyStoreName,
  type SignupSource,
} from "@/lib/slug";
import { useApp } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { PLANS, type PlanId } from "@/lib/types";

const LazyLivePreview = lazy(() => import("@/components/register/LivePreview"));

type RegisterStep = 1 | 2 | 3 | 4 | 5 | 6;

const RUBRO_ICONS: Record<string, React.ReactNode> = {
  floreria: <Flower2 className="w-5 h-5" />,
  ropa: <Shirt className="w-5 h-5" />,
  calzado: <Footprints className="w-5 h-5" />,
  bisuteria: <Gem className="w-5 h-5" />,
  belleza: <Sparkles className="w-5 h-5" />,
  hogar: <Lamp className="w-5 h-5" />,
  comida: <Utensils className="w-5 h-5" />,
  pasteleria: <Cake className="w-5 h-5" />,
  tech: <Smartphone className="w-5 h-5" />,
  regalos: <Gift className="w-5 h-5" />,
  servicios: <Briefcase className="w-5 h-5" />,
  general: <ShoppingBag className="w-5 h-5" />,
};

const SOURCE_ICONS: Record<SignupSource, React.ReactNode> = {
  tiktok: <Video className="w-4 h-4" />,
  facebook: <Share2 className="w-4 h-4" />,
  instagram: <Camera className="w-4 h-4" />,
  recomendacion: <Users className="w-4 h-4" />,
  otro: <Compass className="w-4 h-4" />,
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function handleRadioGroupArrowKey(
  e: React.KeyboardEvent<HTMLButtonElement>,
  index: number,
  refs: React.MutableRefObject<(HTMLButtonElement | null)[]>,
  onArrowFocusSelect: (nextIndex: number) => void,
  onConfirmEnter?: () => void,
) {
  const total = refs.current.length;
  if (total === 0) return;

  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
    e.preventDefault();
    const next = (index + 1) % total;
    refs.current[next]?.focus();
    onArrowFocusSelect(next);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
    e.preventDefault();
    const prev = (index - 1 + total) % total;
    refs.current[prev]?.focus();
    onArrowFocusSelect(prev);
  } else if (e.key === "Enter" && onConfirmEnter) {
    e.preventDefault();
    onConfirmEnter();
  }
}

export const Route = createFileRoute("/register")({
  beforeLoad: async () => {
    const { getActiveSession, getSessionSync, getUserRole } = await import("@/lib/auth");
    try {
      const session = await getActiveSession();
      if (session) {
        const role = getUserRole(session.user);
        throw redirect({ to: role === "super_admin" ? "/super/dashboard" : "/admin" });
      }
    } catch (err) {
      if (err && typeof err === "object" && "to" in err) {
        throw err;
      }
      const session = getSessionSync();
      if (session) {
        const role = getUserRole(session.user);
        throw redirect({ to: role === "super_admin" ? "/super/dashboard" : "/admin" });
      }
    }
  },
  head: () => ({
    meta: [
      { title: "Prueba 7 días gratis — Crea tu Catálogo Digital | Dizi" },
      {
        name: "description",
        content:
          "Registra tu negocio en Dizi y prueba 7 días gratis del plan Pro en 2 minutos. Empieza a vender por WhatsApp hoy mismo.",
      },
      { name: "robots", content: "noindex, follow" },
    ],
    links: [{ rel: "canonical", href: "https://dizi.idenza.site/register" }],
  }),
  component: RegisterPage,
});

function RegisterPage() {
  const navigate = useNavigate();
  const addStore = useApp((s) => s.addStore);
  const setCurrentStore = useApp((s) => s.setCurrentStore);
  const markInviteUsed = useApp((s) => s.markInviteUsed);

  const previewTestMode = useMemo(() => isPreviewTestMode(), []);
  const leadTrackedRef = useRef(false);
  const completeRegTrackedRef = useRef(false);

  const JUST_CREATED_KEY = "dizi_f73a_just_created_store";

  // Si esta pestaña acaba de crear su tienda y la dueña recarga o vuelve con Atrás
  // con la sesión activa, llevarla a elegir sus fotos en vez de un registro vacío (Ajuste 5).
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    (async () => {
      try {
        const raw = window.sessionStorage.getItem(JUST_CREATED_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { id?: string; slug?: string };
        if (!parsed?.id || !parsed?.slug) return;
        const { data } = await supabase.auth.getSession();
        if (cancelled || !data?.session) return;
        window.sessionStorage.removeItem(JUST_CREATED_KEY);
        navigate({
          to: "/admin/productos",
          search: { bienvenida: 1, modo: "fotos" } as any,
          replace: true,
        });
      } catch {
        // Ignorar si sessionStorage no está disponible o JSON inválido
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const [step, setStep] = useState<RegisterStep>(1);
  const [hasLoadedPreview, setHasLoadedPreview] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedNiche, setSelectedNiche] = useState("general");
  const [hasChosenNiche, setHasChosenNiche] = useState(false);
  const [signupCity, setSignupCity] = useState<string | null>(null);
  const [signupSource, setSignupSource] = useState<SignupSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [showTrialBanner, setShowTrialBanner] = useState(true);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Leer parámetros URL (?invite=, ?ref=, ?plan=, ?origen= / utm_source=)
  const searchStr = typeof window !== "undefined" ? window.location.search : "";
  const urlParams = new URLSearchParams(searchStr);
  const inviteToken = urlParams.get("invite");
  const refToken = urlParams.get("ref");
  const requestedPlanParam = urlParams.get("plan") as PlanId | null;
  const [signupUtm] = useState<string | null>(() => extractSignupUtmFromSearch(searchStr));
  const [requestedPlan] = useState<PlanId | null>(
    requestedPlanParam && requestedPlanParam in PLANS ? requestedPlanParam : null,
  );

  // Invite state: si viene ?invite=, arranca en "loading" desde el primer render (sin parpadeo)
  const [inviteState, setInviteState] = useState<RegisterInviteState>(() =>
    inviteToken ? { status: "loading" } : { status: "none" },
  );
  const [invitePlan, setInvitePlan] = useState<PlanId | null>(null);
  const [inviteDurationMonths, setInviteDurationMonths] = useState<number>(1);
  const [inviteDurationValue, setInviteDurationValue] = useState<number | null>(null);
  const [inviteDurationUnit, setInviteDurationUnit] = useState<"days" | "months" | null>(null);
  const [inviteCustomPrice, setInviteCustomPrice] = useState<number | null>(null);

  // Form states
  const [storeName, setStoreName] = useState("");
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const storeNameInputRef = useRef<HTMLInputElement | null>(null);
  const [storePhone, setStorePhone] = useState("");
  const [phoneCountryIso, setPhoneCountryIso] = useState("PE");
  const [phoneCountryDial, setPhoneCountryDial] = useState("51");
  const [isPhoneValid, setIsPhoneValid] = useState(false);

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [createdStoreData, setCreatedStoreData] = useState<{
    id: string;
    slug: string;
    plan: PlanId;
    inviteApplied: boolean;
  } | null>(null);

  const rubroRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const cityRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const sourceRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const autoAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loggedStepsRef = useRef<Set<FunnelStep>>(new Set());

  const trackFunnelStep = useCallback(
    (funnelStep: FunnelStep) => {
      if (previewTestMode) return;
      if (loggedStepsRef.current.has(funnelStep)) return;
      loggedStepsRef.current.add(funnelStep);
      void logFunnelStep(funnelStep, signupUtm);
    },
    [previewTestMode, signupUtm],
  );

  useEffect(() => {
    if (!previewTestMode) {
      rememberFunnelSource(signupUtm);
    }
    trackFunnelStep("vio_registro");
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
      }
    };
  }, [previewTestMode, signupUtm, trackFunnelStep]);

  // Cargar PublicCatalog en diferido recién al salir de la pantalla 1 (RNF-53.3)
  useEffect(() => {
    if (step >= 2 && !hasLoadedPreview) {
      setHasLoadedPreview(true);
    }
  }, [step, hasLoadedPreview]);

  // Si cambia a un país distinto de Perú, limpiar ciudad seleccionada (RF-53.4)
  useEffect(() => {
    if (phoneCountryIso !== "PE" && signupCity !== null) {
      setSignupCity(null);
    }
  }, [phoneCountryIso, signupCity]);

  // Validar invite contra Supabase al montar
  useEffect(() => {
    if (!inviteToken) return;
    let cancelled = false;
    setInviteState({ status: "loading" });

    void (async () => {
      try {
        const { data, error } = await supabase.rpc("check_invite", { p_token: inviteToken });
        if (cancelled) return;
        if (error) {
          console.warn("[register] Error verificando invite:", error.message);
          const statusCode = Number((error as any)?.status ?? (error as any)?.statusCode ?? 0);
          if (isNetworkError(error) || statusCode >= 500 || !error.code) {
            setInviteState({ status: "network_error" });
            return;
          }
          setInviteState({ status: "invalid" });
          toast.warning(INVALID_INVITE_MESSAGE, { duration: 6000 });
          return;
        }
        const inviteArray = data as any[];
        if (!inviteArray || inviteArray.length === 0) {
          console.warn("[register] Invite no encontrado, expirado o ya usado");
          setInviteState({ status: "invalid" });
          toast.warning(INVALID_INVITE_MESSAGE, { duration: 6000 });
          return;
        }
        const invite = inviteArray[0];
        const resolvedPlan = invite.plan as PlanId;
        const resolvedDurationMonths = invite.duration_months ?? 1;
        const resolvedDurationValue = invite.duration_value ?? null;
        const resolvedDurationUnit = (invite.duration_unit as "days" | "months") ?? null;
        const resolvedCustomPrice =
          invite.custom_price !== null && invite.custom_price !== undefined
            ? Number(invite.custom_price)
            : null;
        const resolvedIsTrial =
          resolvedDurationMonths === 0 || resolvedDurationUnit === "days";
        const resolvedDurationText = formatInviteDuration(
          resolvedDurationUnit,
          resolvedDurationValue,
          resolvedDurationMonths,
        );

        setInvitePlan(resolvedPlan);
        setInviteDurationMonths(resolvedDurationMonths);
        setInviteDurationValue(resolvedDurationValue);
        setInviteDurationUnit(resolvedDurationUnit);
        setInviteCustomPrice(resolvedCustomPrice);
        setInviteState({
          status: "valid",
          plan: resolvedPlan,
          isTrial: resolvedIsTrial,
          durationText: resolvedDurationText,
          customPrice: resolvedCustomPrice,
        });
      } catch (err: any) {
        if (cancelled) return;
        console.warn("[register] Error de red verificando invite:", err?.message);
        setInviteState({ status: "network_error" });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [inviteToken]);

  const inviteLoading = inviteState.status === "loading";
  const effectiveInvitePlan: PlanId | null =
    invitePlan && invitePlan !== "semilla" ? invitePlan : null;
  const plan: PlanId = effectiveInvitePlan ?? "semilla";
  const isTrial =
    effectiveInvitePlan !== null &&
    (inviteDurationMonths === 0 || inviteDurationUnit === "days");

  const inviteDurationText = useMemo(() => {
    if (!effectiveInvitePlan) return "";
    return formatInviteDuration(inviteDurationUnit, inviteDurationValue, inviteDurationMonths);
  }, [effectiveInvitePlan, inviteDurationUnit, inviteDurationValue, inviteDurationMonths]);

  const inviteBannerText = useMemo(() => {
    if (!effectiveInvitePlan) return null;
    const priceText =
      inviteCustomPrice !== null ? ` (Precio especial: S/ ${inviteCustomPrice.toFixed(2)})` : "";
    if (inviteDurationUnit === "days" && inviteDurationValue) {
      return `Invitación activa: Plan ${plan.toUpperCase()} por ${inviteDurationValue} días${priceText}`;
    }
    if (inviteDurationUnit === "months" && inviteDurationValue) {
      return `Invitación activa: Plan ${plan.toUpperCase()} por ${inviteDurationValue} ${inviteDurationValue === 1 ? "mes" : "meses"}${priceText}`;
    }
    if (isTrial) {
      return `Invitación activa: ${inviteDurationText} de Prueba en Plan ${plan.toUpperCase()}${priceText}`;
    }
    return `Invitación activa: Plan ${plan.toUpperCase()} por ${inviteDurationMonths} ${inviteDurationMonths === 1 ? "mes" : "meses"}${priceText}`;
  }, [effectiveInvitePlan, inviteCustomPrice, inviteDurationUnit, inviteDurationValue, isTrial, inviteDurationMonths, plan, inviteDurationText]);

  const offerCopy = useMemo(
    () =>
      getRegisterOfferCopy({
        requestedPlan,
        inviteState,
        plans: PLANS,
      }),
    [requestedPlan, inviteState],
  );

  const scheduleAutoAdvance = (targetStep: RegisterStep, funnelStep?: FunnelStep) => {
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
    }
    const delay = prefersReducedMotion() ? 0 : 220;
    autoAdvanceTimerRef.current = setTimeout(() => {
      if (funnelStep) trackFunnelStep(funnelStep);
      setStep(targetStep);
    }, delay);
  };

  const goFromStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeName.trim()) {
      setStep1Error("Escribe el nombre de tu negocio");
      storeNameInputRef.current?.focus();
      return;
    }
    setStep1Error(null);
    trackFunnelStep("completo_nombre");
    setStep(2);
  };

  const handleSelectRubro = (rubroId: string, advance = true) => {
    setSelectedNiche(rubroId);
    setHasChosenNiche(true);
    if (advance) {
      scheduleAutoAdvance(3, "completo_rubro");
    }
  };

  const goFromStep2 = () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    trackFunnelStep("completo_rubro");
    setStep(3);
  };

  const goFromStep3 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhoneValid) return;
    trackFunnelStep("completo_whatsapp");
    if (!leadTrackedRef.current) {
      leadTrackedRef.current = true;
      trackLead("/register");
    }
    setStep(4);
  };

  const goFromStep4 = (skip = false) => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (skip) {
      setSignupCity(null);
      setSignupSource(null);
    }
    trackFunnelStep("completo_datos");
    setStep(5);
  };

  const handleSelectCity = (cityId: string) => {
    const next = signupCity === cityId ? null : cityId;
    setSignupCity(next);
  };

  const handleSelectSource = (sourceId: SignupSource, isKeyboardNav = false) => {
    const next = signupSource === sourceId ? null : sourceId;
    setSignupSource(next);
    if (!isKeyboardNav && next !== null && (phoneCountryIso !== "PE" || signupCity !== null)) {
      scheduleAutoAdvance(5, "completo_datos");
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step !== 5) return;

    if (!acceptedTerms) {
      toast.error("Debes aceptar los Términos de Servicio y la Política de Privacidad para continuar.");
      return;
    }

    const effectiveCity = phoneCountryIso === "PE" ? signupCity : null;
    const isSlugAvailableRemote = async (candidate: string): Promise<boolean> => {
      try {
        const { data, error } = await supabase.rpc("check_slug_available", {
          p_slug: candidate,
        });
        if (error) return true;
        return data !== false;
      } catch {
        return true;
      }
    };

    setLoading(true);
    try {
      const triedSlugs = new Set<string>();
      let cleanSlug = await resolveAvailableStoreSlug({
        storeName,
        city: effectiveCity,
        isAvailable: isSlugAvailableRemote,
      });

      // En cualquier dominio distinto de producción: modo prueba sin llamadas de escritura
      if (previewTestMode) {
        setCreatedStoreData({
          id: "preview-store",
          slug: cleanSlug,
          plan: requestedPlan && requestedPlan !== "semilla" ? requestedPlan : plan,
          inviteApplied: Boolean(effectiveInvitePlan),
        });
        setStep(6);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: storeName, role: "store_owner" },
        },
      });

      let userId = authData.user?.id;

      if (authError) {
        if (authError.message?.includes("already registered") || authError.status === 422) {
          const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
          if (signInError) {
            throw new Error("EMAIL_ALREADY_REGISTERED");
          }
          userId = signInData.user?.id;
        } else {
          throw authError;
        }
      }

      if (!userId) throw new Error("MISSING_USER_ID");

      const {
        data: { session: currentSession },
      } = await supabase.auth.getSession();
      if (!currentSession) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (signInError) {
          throw new Error("AUTO_SIGNIN_FAILED");
        }
      }

      const newStoreId = "s_" + Math.random().toString(36).substring(2, 9);
      const newCategoryId = "c_" + Math.random().toString(36).substring(2, 9);

      const planExpiresAt = (() => {
        if (plan === "semilla") return undefined;
        const d = new Date();
        if (inviteDurationUnit === "days" && inviteDurationValue) {
          d.setDate(d.getDate() + inviteDurationValue);
          return d.toISOString();
        }
        if (inviteDurationUnit === "months" && inviteDurationValue) {
          d.setMonth(d.getMonth() + inviteDurationValue);
          return d.toISOString();
        }
        if (isTrial) {
          d.setDate(d.getDate() + 15);
          return d.toISOString();
        }
        if (inviteDurationMonths) {
          d.setMonth(d.getMonth() + inviteDurationMonths);
          return d.toISOString();
        }
        return undefined;
      })();

      const rubroDefaults = getRubroDefaults(selectedNiche);
      const nowIso = new Date().toISOString();

      const baseStorePayload = {
        id: newStoreId,
        name: storeName.trim() || "Mi Nueva Tienda",
        phone: storePhone,
        countryCode: phoneCountryDial,
        countryIso: phoneCountryIso,
        plan: (effectiveInvitePlan ?? "semilla") as PlanId,
        requestedPlan: requestedPlan && requestedPlan !== "semilla" ? requestedPlan : undefined,
        termsAcceptedAt: nowIso,
        onboardingCompleted: true,
        active: true,
        isPublished: true,
        createdAt: nowIso,
        whatsappClicks: 0,
        model: rubroDefaults.model,
        brandColor: rubroDefaults.preset.values.brandColor,
        bgColor: rubroDefaults.preset.values.bgColor,
        cardBg: rubroDefaults.preset.values.cardBg,
        textColor: rubroDefaults.preset.values.textColor,
        accentColor: rubroDefaults.preset.values.accentColor,
        catalogTypography: rubroDefaults.preset.values.typography,
        cardStyle: rubroDefaults.preset.values.cardStyle,
        borderRadius: rubroDefaults.preset.values.borderRadius,
        imgShape: rubroDefaults.preset.values.imgShape,
        isDark: rubroDefaults.preset.values.isDark,
        ownerId: userId,
        niche: rubroDefaults.rubro.id,
        photoFormat: rubroDefaults.photoFormat,
        planExpiresAt,
        subscriptionStatus: (
          plan === "semilla"
            ? "trial"
            : inviteDurationUnit === "days" || isTrial
              ? "trial"
              : "active"
        ) as "trial" | "active",
        planDurationMonths:
          plan === "semilla"
            ? undefined
            : inviteDurationUnit === "days" || isTrial
              ? 0
              : (inviteDurationValue ?? inviteDurationMonths),
        customPrice: inviteCustomPrice !== null ? inviteCustomPrice : undefined,
        referredBy: refToken || undefined,
        signupSource: signupSource ?? null,
        signupUtm: signupUtm ?? null,
        signupCity: effectiveCity ?? null,
        categories: [{ id: newCategoryId, name: "Principal" }],
        products: [],
      };

      const maxSlugRetries = 6;
      for (let attempt = 0; attempt < maxSlugRetries; attempt++) {
        try {
          await addStore({
            ...baseStorePayload,
            slug: cleanSlug,
          });
          break;
        } catch (storeErr: any) {
          const isDuplicateSlug =
            storeErr?.message?.includes("stores_slug_key") || storeErr?.code === "23505";
          if (!isDuplicateSlug || attempt === maxSlugRetries - 1) {
            throw storeErr;
          }
          triedSlugs.add(cleanSlug);
          cleanSlug = await resolveAvailableStoreSlug({
            storeName,
            city: effectiveCity,
            isAvailable: async (candidate) =>
              !triedSlugs.has(candidate) && (await isSlugAvailableRemote(candidate)),
          });
        }
      }

      let inviteApplied = false;
      if (inviteToken && effectiveInvitePlan) {
        try {
          await markInviteUsed(inviteToken, newStoreId);
          inviteApplied = true;
        } catch (inviteErr: any) {
          console.error("Invite activation error after store creation:", {
            code: inviteErr?.code,
            status: inviteErr?.status ?? inviteErr?.statusCode,
            message: inviteErr?.message,
          });
          toast.warning(
            "Tu tienda ya está creada, pero no pudimos aplicar tu invitación. Escríbenos por WhatsApp y lo arreglamos.",
            { duration: 8000 },
          );
        }
      }

      trackFunnelStep("creo_cuenta");
      if (!completeRegTrackedRef.current) {
        completeRegTrackedRef.current = true;
        trackCompleteRegistration(rubroDefaults.rubro.id, "/register");
      }
      setCurrentStore(newStoreId);
      try {
        window.sessionStorage.setItem(
          JUST_CREATED_KEY,
          JSON.stringify({ id: newStoreId, slug: cleanSlug }),
        );
      } catch {
        // Ignorar si sessionStorage no está disponible
      }
      setCreatedStoreData({
        id: newStoreId,
        slug: cleanSlug,
        plan: requestedPlan ?? plan,
        inviteApplied,
      });
      setStep(6);
    } catch (err: any) {
      console.error("Registration error:", {
        code: err?.code,
        status: err?.status ?? err?.statusCode,
        message: err?.message,
      });
      toast.error(classifyRegisterError(err));
    } finally {
      setLoading(false);
    }
  };

  const slideMeta: Record<
    RegisterStep,
    { titleLead: string; titleMuted: string; hint: string }
  > = {
    1: {
      titleLead: "¿Cómo se llama",
      titleMuted: "tu negocio?",
      hint: "",
    },
    2: {
      titleLead: "¿Qué",
      titleMuted: "vendes?",
      hint: "Elegimos un diseño y colores pensados para tu rubro.",
    },
    3: {
      titleLead: "¿A qué WhatsApp te escriben",
      titleMuted: "tus clientes?",
      hint: "Tus clientes te enviarán sus pedidos directo a este número.",
    },
    4: {
      titleLead: "Dos datos",
      titleMuted: "rápidos",
      hint: "Opcional: nos ayuda a mejorar Dizi para tu ciudad.",
    },
    5: {
      titleLead: "Crea",
      titleMuted: "tu cuenta",
      hint: offerCopy.step5Hint,
    },
    6: {
      titleLead: "",
      titleMuted: "",
      hint: "",
    },
  };

  const currentMeta = slideMeta[step];
  const resolvedSlugForPreview = slugifyStoreName(storeName) || "tu-negocio";

  const handleBack = () => {
    if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
    if (step > 1 && step < 6) {
      setStep((step - 1) as RegisterStep);
    }
  };

  return (
    <SlideShell
      step={step}
      totalSteps={5}
      titleLead={currentMeta.titleLead}
      titleMuted={currentMeta.titleMuted}
      hintText={currentMeta.hint}
      onBack={step > 1 && step < 6 ? handleBack : undefined}
      isPreviewTestMode={previewTestMode}
      showTrialBanner={
        isTrial && showTrialBanner && !(step === 6 && !createdStoreData?.inviteApplied)
      }
      onDismissTrialBanner={() => setShowTrialBanner(false)}
      trialBannerText={
        effectiveInvitePlan
          ? `${inviteDurationText} de Plan ${PLANS[plan]?.name || plan.toUpperCase()} Gratis`
          : undefined
      }
      inviteLoading={inviteLoading}
      inviteBannerText={
        step === 6 && !createdStoreData?.inviteApplied ? null : inviteBannerText
      }
      invalidInviteMessage={offerCopy.invalidInviteMessage}
      networkErrorInviteMessage={offerCopy.networkErrorInviteMessage}
      rightAction={
        step === 4 ? (
          <button
            type="button"
            data-testid="step4-skip-btn"
            onClick={() => goFromStep4(true)}
            className="min-h-[44px] px-3 rounded-xl text-[15px] font-semibold text-[#312E81] hover:bg-[#312E81]/8 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Saltar
          </button>
        ) : undefined
      }
      renderPreview={(compact) =>
        step === 6 ? (
          compact ? null : <PreviewHeaderStub storeName={storeName} />
        ) : step === 1 ? (
          <PreviewHeaderStub storeName={storeName} showCatalogLabel={compact} />
        ) : step === 2 && !hasChosenNiche ? (
          <PreviewHeaderStub
            storeName={storeName}
            showNeutralCards={true}
            testId={compact ? "live-preview-compact" : "live-preview-desktop"}
          />
        ) : !hasLoadedPreview ? (
          <PreviewHeaderStub storeName={storeName} showNeutralCards={true} />
        ) : (
          <Suspense fallback={<PreviewHeaderStub storeName={storeName} showNeutralCards={true} />}>
            <LazyLivePreview
              storeName={storeName}
              niche={selectedNiche}
              phone={isPhoneValid ? storePhone : ""}
              countryCode={phoneCountryDial}
              countryIso={phoneCountryIso}
              slug={resolvedSlugForPreview}
              showWhatsappButton={isPhoneValid || step >= 4}
              compact={compact}
            />
          </Suspense>
        )
      }
    >
      {/* PANTALLA 1: Nombre del negocio */}
      {step === 1 && (
        <form onSubmit={goFromStep1} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="register-store-name" className="sr-only">
              Nombre de tu negocio
            </label>
            <input
              ref={storeNameInputRef}
              id="register-store-name"
              type="text"
              autoComplete="organization"
              value={storeName}
              onChange={(e) => {
                const next = e.target.value;
                setStoreName(next);
                if (step1Error && next.trim()) {
                  setStep1Error(null);
                }
              }}
              aria-invalid={Boolean(step1Error)}
              aria-describedby={step1Error ? "register-store-name-error" : undefined}
              placeholder="Ej. Florería María"
              className="w-full min-h-[52px] rounded-2xl border border-[#312E81]/25 bg-white px-4 text-[16px] text-[#1E1B4B] placeholder:text-[#312E81]/45 focus:border-[#312E81] focus:ring-2 focus:ring-[#312E81]/20 focus:outline-none"
            />
            {step1Error && (
              <p
                id="register-store-name-error"
                data-testid="step1-name-error"
                role="alert"
                aria-live="polite"
                className="text-[14px] font-medium text-[#B91C1C]"
              >
                {step1Error}
              </p>
            )}
          </div>

          <button
            type="submit"
            className="w-full min-h-[52px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] active:scale-[0.99] text-[#1E1B4B] text-[16px] font-bold transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Continuar
          </button>

          {offerCopy.showStep1Offer && (
            <div data-testid="step1-offer-block" className="space-y-1 pt-0.5 text-[#1E1B4B]">
              <p className="text-[15px] font-bold leading-snug text-[#1E1B4B]">
                {offerCopy.step1Title}
              </p>
              <p className="text-[14px] leading-snug text-[#312E81]">
                {offerCopy.step1Body}
              </p>
            </div>
          )}

          <div className="text-center text-[14px] text-[#312E81] pt-1">
            ¿Ya tienes cuenta?{" "}
            <Link
              to="/login"
              data-testid="step1-login-link"
              className="text-[#312E81] font-semibold underline underline-offset-2"
            >
              Inicia sesión
            </Link>
          </div>
        </form>
      )}

      {/* PANTALLA 2: Rubro (12 tarjetas, avance automático con un toque) */}
      {step === 2 && (
        <div className="space-y-4">
          <div
            role="radiogroup"
            aria-label="¿Qué vendes?"
            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
          >
            {RUBROS.map((rubro, idx) => {
              const isChecked = hasChosenNiche && selectedNiche === rubro.id;
              return (
                <ChoiceCard
                  key={rubro.id}
                  ref={(el) => {
                    rubroRefs.current[idx] = el;
                  }}
                  label={rubro.label}
                  icon={RUBRO_ICONS[rubro.id] ?? <ShoppingBag className="w-5 h-5" />}
                  selected={isChecked}
                  compact
                  dataAttrs={{ "data-niche": rubro.id }}
                  onSelect={() => handleSelectRubro(rubro.id, true)}
                  onKeyDown={(e) =>
                    handleRadioGroupArrowKey(
                      e,
                      idx,
                      rubroRefs,
                      (nextIdx) => handleSelectRubro(RUBROS[nextIdx].id, false),
                      () => goFromStep2(),
                    )
                  }
                />
              );
            })}
          </div>

          <button
            type="button"
            disabled={!hasChosenNiche}
            onClick={goFromStep2}
            className="w-full min-h-[48px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] disabled:opacity-50 disabled:cursor-not-allowed text-[#1E1B4B] text-[16px] font-bold transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Continuar
          </button>
        </div>
      )}

      {/* PANTALLA 3: WhatsApp */}
      {step === 3 && (
        <form onSubmit={goFromStep3} className="space-y-4">
          <div className="space-y-2">
            <label className="block text-[16px] font-medium text-[#1E1B4B]">
              Número de WhatsApp de ventas
            </label>
            <PhoneInput
              value={storePhone}
              countryIso={phoneCountryIso}
              inputClassName="h-12 text-[16px] border-[#312E81]/25 bg-white text-[#1E1B4B] focus:border-[#312E81]"
              triggerClassName="h-12 border-[#312E81]/25 bg-white text-[#1E1B4B]"
              onChange={({ digits, countryIso, dial, valid }) => {
                setStorePhone(digits);
                setPhoneCountryIso(countryIso);
                setPhoneCountryDial(dial);
                setIsPhoneValid(valid);
              }}
              required
            />
          </div>

          <button
            type="submit"
            disabled={!isPhoneValid}
            className="w-full min-h-[52px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-[#1E1B4B] text-[16px] font-bold transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Continuar
          </button>
        </form>
      )}

      {/* PANTALLA 4: Dos datos rápidos (ciudad en Perú + cómo nos conociste, opcionales) */}
      {step === 4 && (
        <div className="space-y-5">
          {phoneCountryIso === "PE" && (
            <div data-testid="step4-city-section" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[16px] font-semibold text-[#1E1B4B]">
                  ¿En qué ciudad vendes?
                </span>
                <span className="text-[13px] text-[#312E81]/75">Opcional</span>
              </div>
              <div
                role="radiogroup"
                aria-label="¿En qué ciudad vendes?"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              >
                {CIUDADES.map((city, idx) => (
                  <ChoiceCard
                    key={city.id}
                    ref={(el) => {
                      cityRefs.current[idx] = el;
                    }}
                    label={city.label}
                    icon={<MapPin className="w-4 h-4" />}
                    selected={signupCity === city.id}
                    compact
                    dataAttrs={{ "data-signup-city": city.id }}
                    onSelect={() => handleSelectCity(city.id)}
                    onKeyDown={(e) =>
                      handleRadioGroupArrowKey(
                        e,
                        idx,
                        cityRefs,
                        (nextIdx) => setSignupCity(CIUDADES[nextIdx].id),
                        () => goFromStep4(false),
                      )
                    }
                  />
                ))}
              </div>
            </div>
          )}

          <div data-testid="step4-source-section" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[16px] font-semibold text-[#1E1B4B]">
                ¿Cómo nos conociste?
              </span>
              <span className="text-[13px] text-[#312E81]/75">Opcional</span>
            </div>
            <div
              role="radiogroup"
              aria-label="¿Cómo nos conociste?"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            >
              {SIGNUP_SOURCES.map((sourceId, idx) => (
                <ChoiceCard
                  key={sourceId}
                  ref={(el) => {
                    sourceRefs.current[idx] = el;
                  }}
                  label={SIGNUP_SOURCE_LABELS[sourceId]}
                  icon={SOURCE_ICONS[sourceId]}
                  selected={signupSource === sourceId}
                  compact
                  dataAttrs={{ "data-signup-source": sourceId }}
                  onSelect={() => handleSelectSource(sourceId, false)}
                  onKeyDown={(e) =>
                    handleRadioGroupArrowKey(
                      e,
                      idx,
                      sourceRefs,
                      (nextIdx) => setSignupSource(SIGNUP_SOURCES[nextIdx]),
                      () => goFromStep4(false),
                    )
                  }
                />
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => goFromStep4(false)}
            className="w-full min-h-[52px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] active:scale-[0.99] text-[#1E1B4B] text-[16px] font-bold transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            Continuar
          </button>
        </div>
      )}

      {/* PANTALLA 5: Crea tu cuenta */}
      {step === 5 && (
        <form onSubmit={handleRegister} className="space-y-4">
          <div
            data-testid="step5-offer-box"
            className="rounded-2xl border border-[#312E81]/15 bg-white px-4 py-3 text-[13px] font-medium text-[#312E81]"
          >
            {offerCopy.step5OfferText}
          </div>

          {/* Correo */}
          <div className="space-y-1.5">
            <label
              htmlFor="register-email"
              className="block text-[16px] font-medium text-[#1E1B4B]"
            >
              Correo electrónico
            </label>
            <input
              id="register-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[48px] rounded-2xl border border-[#312E81]/25 bg-white px-4 text-[16px] text-[#1E1B4B] focus:border-[#312E81] focus:ring-2 focus:ring-[#312E81]/20 focus:outline-none"
              placeholder="tu@correo.com"
              required
            />
          </div>

          {/* Contraseña */}
          <div className="space-y-1.5">
            <label
              htmlFor="register-password"
              className="block text-[16px] font-medium text-[#1E1B4B]"
            >
              Contraseña
            </label>
            <div className="relative">
              <input
                id="register-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[48px] rounded-2xl border border-[#312E81]/25 bg-white pl-4 pr-12 text-[16px] text-[#1E1B4B] focus:border-[#312E81] focus:ring-2 focus:ring-[#312E81]/20 focus:outline-none"
                placeholder="Mínimo 6 caracteres"
                required
                minLength={6}
              />
              <button
                type="button"
                aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-11 w-11 flex items-center justify-center text-[#312E81]/70 hover:text-[#312E81] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Términos y privacidad */}
          <div className="flex items-start gap-3 pt-1">
            <input
              type="checkbox"
              id="acceptTerms"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-1 h-5 w-5 rounded border-[#312E81]/40 text-[#312E81] focus:ring-[#312E81] cursor-pointer shrink-0"
              required
            />
            <label
              htmlFor="acceptTerms"
              className="text-[14px] text-[#1E1B4B] leading-snug cursor-pointer select-none"
            >
              Acepto los{" "}
              <Link
                to="/terminos"
                target="_blank"
                className="text-[#312E81] font-semibold underline underline-offset-2"
              >
                Términos de Servicio
              </Link>{" "}
              y la{" "}
              <Link
                to="/privacidad"
                target="_blank"
                className="text-[#312E81] font-semibold underline underline-offset-2"
              >
                Política de Privacidad
              </Link>
              .
            </label>
          </div>

          <button
            type="submit"
            disabled={loading || !acceptedTerms}
            className="w-full min-h-[52px] rounded-2xl bg-[#FF5C39] hover:bg-[#ff4b24] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed text-[#1E1B4B] text-[16px] font-bold flex items-center justify-center gap-2 transition-all motion-reduce:transition-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#312E81]"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-[#1E1B4B]/40 border-t-[#1E1B4B] rounded-full animate-spin" />
                <span>Creando catálogo...</span>
              </>
            ) : (
              <>
                <span>Crear mi catálogo</span>
                <Rocket className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </button>

          <div className="text-center text-[14px] text-[#312E81]/80 pt-1">
            ¿Ya tienes una cuenta?{" "}
            <Link
              to="/login"
              className="text-[#312E81] font-semibold underline underline-offset-2"
            >
              Inicia sesión
            </Link>
          </div>
        </form>
      )}

      {/* PANTALLA 6: Celebración */}
      {step === 6 && createdStoreData && (
        <CelebrationSlide
          storeName={storeName}
          slug={createdStoreData.slug}
          requestedPlan={requestedPlan}
          isPreviewTestMode={previewTestMode}
          niche={selectedNiche}
          phone={isPhoneValid ? storePhone : ""}
          countryCode={phoneCountryDial}
          countryIso={phoneCountryIso}
          invitePlan={createdStoreData.inviteApplied ? effectiveInvitePlan : null}
          inviteDurationText={createdStoreData.inviteApplied ? inviteDurationText : ""}
          onGoToFirstProduct={() => {
            if (previewTestMode) {
              toast.info("Modo prueba: en producción este botón abre la galería para elegir tus fotos.");
              return;
            }
            try {
              window.sessionStorage.removeItem(JUST_CREATED_KEY);
            } catch {
              // Ignorar
            }
            navigate({ to: "/admin/productos", search: { bienvenida: 1, modo: "fotos" } as any });
          }}
          onGoToSingleProduct={() => {
            if (previewTestMode) {
              toast.info("Modo prueba: en producción este botón te lleva a subir un producto.");
              return;
            }
            try {
              window.sessionStorage.removeItem(JUST_CREATED_KEY);
            } catch {
              // Ignorar
            }
            navigate({ to: "/admin/productos", search: { bienvenida: 1 } as any });
          }}
          onGoToAdmin={() => {
            try {
              window.sessionStorage.removeItem(JUST_CREATED_KEY);
            } catch {
              // Ignorar
            }
            if (!previewTestMode) {
              void logFunnelStep("salto_producto", signupUtm ?? undefined);
            }
            navigate({ to: "/admin/dashboard" });
          }}
        />
      )}
    </SlideShell>
  );
}
