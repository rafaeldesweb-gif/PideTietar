import React, { useEffect, useRef, useState, Suspense, lazy } from 'react';
import { useApp, getSessionToken } from './context/AppContext';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { BusinessDetailView } from './components/BusinessDetailView';
import { ErrorPage, LoadingPage } from './components/ErrorAndLoading';
import { ProjectLogo } from './components/ProjectLogo';
import { Business, Product } from './types';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { SeoHead } from './components/SeoHead';
import { Breadcrumbs, homeBreadcrumb, categoriesBreadcrumb } from './components/Breadcrumbs';

// Los paneles, modales y vistas secundarias se cargan sólo cuando se abren:
// antes viajaban en el bundle inicial (más de 1 MB) aunque nadie los usara.
const ProductCustomizerModal = lazy(() =>
  import('./components/ProductCustomizerModal').then((module) => ({ default: module.ProductCustomizerModal })),
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((module) => ({ default: module.CartDrawer })),
);
const OrdersView = lazy(() =>
  import('./components/OrdersView').then((module) => ({ default: module.OrdersView })),
);
const BusinessDashboard = lazy(() =>
  import('./components/BusinessDashboard').then((module) => ({ default: module.BusinessDashboard })),
);
const CourierDashboard = lazy(() =>
  import('./components/CourierDashboard').then((module) => ({ default: module.CourierDashboard })),
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((module) => ({ default: module.AdminDashboard })),
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((module) => ({ default: module.AuthModal })),
);
const AvatarEditorModal = lazy(() =>
  import('./components/AvatarEditorModal').then((module) => ({ default: module.AvatarEditorModal })),
);
const ResetPasswordView = lazy(() =>
  import('./components/ResetPasswordView').then((module) => ({ default: module.ResetPasswordView })),
);
const TermsAndConditionsView = lazy(() =>
  import('./components/TermsAndConditionsView').then((module) => ({ default: module.TermsAndConditionsView })),
);
const ContactView = lazy(() =>
  import('./components/ContactView').then((module) => ({ default: module.ContactView })),
);
const GameCardsRow = lazy(() =>
  import('./components/GameCardsRow').then((module) => ({ default: module.GameCardsRow })),
);
const GameHub = lazy(() =>
  import('./components/GameHub').then((module) => ({ default: module.GameHub })),
);
const GameDetailView = lazy(() =>
  import('./components/GameDetailView').then((module) => ({ default: module.GameDetailView })),
);
const GamePlayer = lazy(() =>
  import('./components/GamePlayer').then((module) => ({ default: module.GamePlayer })),
);

/** Token del enlace de recuperación si la URL trae #restablecer-clave?token=… */
const readResetTokenFromHash = (): string | null => {
  const hash = decodeURIComponent(window.location.hash || '');
  const match = hash.match(/#restablecer-clave\?(?:[^#]*&)?token=([0-9a-fA-F]+)/);
  return match ? match[1] : null;
};

const isTermsHash = (hash: string): boolean =>
  hash === '#terminos-y-condiciones' ||
  hash === '#terminos-repartidores' ||
  hash === '#terminos-clientes' ||
  hash === '#terminos-negocios' ||
  hash === '#politica-privacidad' ||
  hash === '#politica-cookies';

const isContactHash = (hash: string): boolean => hash === '#contacto';

/**
 * Rutas de PideYa Play: hub (`#juegos`), ficha (`#juego/<id>`) y partida
 * (`#jugar/<id>`). Así el atrás del navegador retrocede un solo paso.
 */
type PlayLocation =
  | { kind: 'hub' }
  | { kind: 'ficha'; gameId: string }
  | { kind: 'partida'; gameId: string };

const parsePlayHash = (hash: string): PlayLocation | null => {
  const value = decodeURIComponent(hash || '');
  if (value === '#juegos') return { kind: 'hub' };
  const ficha = value.match(/^#juego\/([\w.-]+)$/);
  if (ficha) return { kind: 'ficha', gameId: ficha[1] };
  const partida = value.match(/^#jugar\/([\w.-]+)$/);
  if (partida) return { kind: 'partida', gameId: partida[1] };
  return null;
};

// El catálogo es público; las fichas y las partidas requieren sesión para
// evitar que un enlace directo permita saltarse el acceso al juego.
const readInitialPlayLocation = (): PlayLocation | null => {
  const play = parsePlayHash(window.location.hash);
  if (play?.kind === 'hub') return play;
  return getSessionToken() ? play : null;
};

const readInitialView = (): string => {
  if (isTermsHash(window.location.hash)) return 'terms';
  if (isContactHash(window.location.hash)) return 'contact';
  const play = readInitialPlayLocation();
  if (play) return play.kind === 'partida' ? 'juego-activo' : 'juegos';
  return 'home';
};

// Profundidad de PideYa Play: portada/hub 0, ficha 1, partida 2. Al bajar
// un nivel se apila una entrada de historial; al subir se sustituye la actual.
const playDepth = (
  view: string,
  selectedGameId: string | null,
  activeGameId: string | null,
): number => {
  if (view === 'juego-activo' && activeGameId) return 2;
  if (view === 'juegos' && selectedGameId) return 1;
  return 0;
};


// El minijuego se carga solo al entrar: así el motor y sus estilos no pesan en
// la portada ni en los paneles.
const RepartoExpress = lazy(() => import('./games/RepartoExpress/RepartoExpress'));

const GamesLoadingFallback: React.FC = () => (
  <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-[#061033] text-white">
    <ProjectLogo variant="split" />
    <p className="text-sm font-semibold tracking-wide text-[#bfe9ff]">Cargando Reparto Express…</p>
  </div>
);

export default function App() {
  const { 
    notification, 
    isLoading, 
    setIsLoading, 
    pageError, 
    setPageError,
    currentUser,
    businesses,
    sessionChecked
  } = useApp();

  const [currentView, setCurrentView] = useState<string>(readInitialView);
  const [selectedBusiness, setSelectedBusiness] = useState<Business | null>(null);
  // La ficha y la partida se recuperan de la URL al recargar o al abrir un
  // enlace pegado (#juego/<id> y #jugar/<id>).
  const [selectedGameId, setSelectedGameId] = useState<string | null>(() => {
    const play = readInitialPlayLocation();
    return play?.kind === 'ficha' ? play.gameId : null;
  });
  const [activeGameId, setActiveGameId] = useState<string | null>(() => {
    const play = readInitialPlayLocation();
    return play?.kind === 'partida' ? play.gameId : null;
  });

  const activeSelectedBusiness = selectedBusiness
    ? businesses.find((business) => business.id === selectedBusiness.id) ?? selectedBusiness
    : null;

  // Modals state
  const [cartOpen, setCartOpen] = useState(false);
  // El modal de acceso no abre de primeras: la portada es navegable sin sesión.
  // Se abre sólo bajo demanda (botón "Entrar") o al intentar finalizar una
  // compra anónima desde el carrito.
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [customizerProduct, setCustomizerProduct] = useState<Product | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(() => readResetTokenFromHash());
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);

  // El hash de la URL puede cambiar sin recargar la página: al pegar otro
  // enlace de recuperación (cada token nuevo anula el anterior), al pulsar el
  // atrás del navegador o al editar la barra de direcciones. Un único listener
  // aplica la ruta al estado de React y no escribe historial por su cuenta.
  useEffect(() => {
    const applyLocation = () => {
      setResetToken(readResetTokenFromHash());
      const hash = window.location.hash;
      if (isTermsHash(hash)) {
        setSelectedGameId(null);
        setActiveGameId(null);
        setCurrentView('terms');
        return;
      }
      if (isContactHash(hash)) {
        setSelectedGameId(null);
        setActiveGameId(null);
        setCurrentView('contact');
        return;
      }
      const play = readInitialPlayLocation();
      if (play?.kind === 'partida') {
        setSelectedGameId(null);
        setActiveGameId(play.gameId);
        setCurrentView('juego-activo');
        return;
      }
      if (play?.kind === 'ficha') {
        setActiveGameId(null);
        setSelectedGameId(play.gameId);
        setCurrentView('juegos');
        return;
      }
      if (play?.kind === 'hub') {
        setActiveGameId(null);
        setSelectedGameId(null);
        setCurrentView('juegos');
        return;
      }
      // URL sin ruta de juegos: sale de PideYa Play, pero no toca los
      // paneles ni el resto de vistas.
      setActiveGameId(null);
      setSelectedGameId(null);
      setCurrentView((view) => (view === 'juegos' || view === 'juego-activo' ? 'home' : view));
    };
    window.addEventListener('hashchange', applyLocation);
    window.addEventListener('popstate', applyLocation);
    return () => {
      window.removeEventListener('hashchange', applyLocation);
      window.removeEventListener('popstate', applyLocation);
    };
  }, []);

  // El avatar de la cabecera: el administrador de negocio edita sólo la foto
  // (sus datos completos están en "DATOS DEL NEGOCIO"); el resto de roles
  // conserva el modal de perfil completo.
  const handleAvatarButton = () => {
    if (currentUser?.role === 'BUSINESS_ADMIN') {
      setAvatarModalOpen(true);
      return;
    }
    setAuthModalOpen(true);
  };
  const [customizerBizId, setCustomizerBizId] = useState<string | null>(null);
  const canAccessCourierDashboard = !!currentUser && (currentUser.role === 'PLATFORM_COURIER' || currentUser.role === 'BUSINESS_COURIER') && currentUser.isEmailVerified && (currentUser.courierProfile?.confirmation === 'SUPERADMIN' || currentUser.courierProfile?.confirmation === 'BUSINESS_EMAIL');
  const canAccessBusinessDashboard = !!currentUser && (currentUser.role === 'BUSINESS_ADMIN' || currentUser.role === 'SUPERADMIN');
  const canAccessAdminDashboard = !!currentUser && currentUser.role === 'SUPERADMIN';

  const handleOpenProductCustomizer = (prod: Product, bizId: string) => {
    setCustomizerProduct(prod);
    setCustomizerBizId(bizId);
  };

  const handleSelectBusiness = (biz: Business) => {
    setSelectedBusiness(biz);
    setCurrentView('business-detail');
  };

  // Cada vez que se abra una "página" (cambio de vista), el scroll vuelve al inicio.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentView]);

  // El catálogo se puede consultar sin sesión. Las fichas y partidas, en
  // cambio, vuelven a la portada si la sesión ya no es válida.
  useEffect(() => {
    if (!sessionChecked || currentUser) return;
    if (currentView === 'juegos' && !selectedGameId) return;
    if (currentView !== 'juegos' && currentView !== 'juego-activo') return;
    setSelectedGameId(null);
    setActiveGameId(null);
    setCurrentView('home');
  }, [sessionChecked, currentUser, currentView, selectedGameId]);

  // La ruta de PideYa Play vive en la URL para poder compartirla y para
  // sobrevivir a una recarga. Al bajar un nivel (ficha, partida) se apila una
  // entrada; al subir se sustituye la actual, de modo que «Volver» y el atrás
  // del navegador retroceden siempre un solo paso sin acumular historial.
  const playDepthRef = useRef(playDepth(currentView, selectedGameId, activeGameId));
  useEffect(() => {
    const desired =
      currentView === 'juego-activo' && activeGameId
        ? `#jugar/${encodeURIComponent(activeGameId)}`
        : currentView === 'juegos' && selectedGameId
          ? `#juego/${encodeURIComponent(selectedGameId)}`
          : currentView === 'juegos' && !selectedGameId
            ? '#juegos'
            : '';
    const nextDepth = playDepth(currentView, selectedGameId, activeGameId);
    const previousDepth = playDepthRef.current;
    playDepthRef.current = nextDepth;

    const currentHash = window.location.hash;
    if (desired === currentHash) return;
    // Otras rutas (términos, contacto, recuperación, paneles) no se tocan aquí.
    if (!desired && !parsePlayHash(currentHash)) return;

    const url = desired || window.location.pathname + window.location.search;
    const state = { pideyaPlay: desired || null, pideyaFrom: currentHash };
    if (nextDepth > previousDepth) {
      window.history.pushState(state, '', url);
    } else {
      window.history.replaceState(state, '', url);
    }
  }, [currentView, selectedGameId, activeGameId, currentUser]);

  // Un paso atrás real: si la entrada actual la escribió este navegador, el
  // atrás recupera la entrada anterior (la ficha) sin apilar una copia. En un
  // enlace abierto directamente no hay entrada previa y se usa el fallback.
  const goBackInPlayHistory = (): boolean => {
    const state = window.history.state as { pideyaPlay?: string | null } | null;
    if (!state || state.pideyaPlay === undefined) return false;
    window.history.back();
    return true;
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 font-sans transition-colors duration-200">
      
      {/* Global Notifications Toast (centrado en pantalla, por encima del modal) */}
      {notification && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[120] animate-in fade-in zoom-in-95 duration-200">
          <div className={`flex items-center space-x-2 px-5 py-4 rounded-2xl shadow-2xl border text-sm font-semibold max-w-md ${
            notification.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
              : notification.type === 'error'
              ? 'bg-red-50 dark:bg-red-950 border-red-300 dark:border-red-800 text-red-900 dark:text-red-100'
              : 'bg-amber-50 dark:bg-amber-950 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-100'
          }`}>
            {notification.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />}
            {notification.type === 'error' && <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />}
            {notification.type === 'info' && <Info className="w-5 h-5 text-amber-600 shrink-0" />}
            <span className="flex-1">{notification.message}</span>
          </div>
        </div>
      )}

      {/* Main Header & Navbar */}
      <Header
        setCurrentView={(view) => {
          setSelectedBusiness(null);
          // Cualquier destino del menú sale de PideYa Play (ficha/partida).
          setSelectedGameId(null);
          setActiveGameId(null);
          setCurrentView(view);
        }}
        openCart={() => setCartOpen(true)}
        openAuthModal={() => setAuthModalOpen(true)}
        onAvatarClick={handleAvatarButton}
      />

      {/* Main App Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 pb-6">
        <Suspense fallback={<LoadingPage message="Cargando el valle…" />}>
        {isLoading ? (
          <LoadingPage message="Conectando con la red del Valle del Tiétar..." />
        ) : pageError ? (
          <ErrorPage
            errorMessage={pageError}
            onRetry={() => {
              setPageError(null);
              setIsLoading(true);
              setTimeout(() => setIsLoading(false), 500);
            }}
            onGoHome={() => {
              setPageError(null);
              setCurrentView('home');
            }}
          />
        ) : (
          <>
            {currentView === 'terms' && (
              <TermsAndConditionsView
                onBack={() => {
                  if (window.opener && !window.opener.closed) {
                    window.opener.focus();
                    window.close();
                    return;
                  }
                  window.history.back();
                  setCurrentView('home');
                }}
              />
            )}
            {currentView === 'contact' && (
              <ContactView
                onBack={() => {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                  setCurrentView('home');
                }}
              />
            )}
            {currentView === 'home' && (
              <>
                <SeoHead
                  title="PideYa - Todo el valle a tu puerta"
                  description="Plataforma de delivery y comercio local en el Valle del Tiétar con gestión de pedidos, negocios, repartidores, pagos y sincronización."
                  type="website"
                />
                <Breadcrumbs items={[homeBreadcrumb]} />
                <HomeView
                  onSelectBusiness={handleSelectBusiness}
                  openProductCustomizer={handleOpenProductCustomizer}
                />
              </>
            )}

            {currentView === 'business-detail' && activeSelectedBusiness && (
              <>
                <SeoHead
                  title={activeSelectedBusiness.name}
                  description={`Conoce ${activeSelectedBusiness.name}, comercio del Valle del Tiétar. Carta, horarios y reparto a domicilio.`}
                  type="business"
                  image={activeSelectedBusiness.logoUrl || activeSelectedBusiness.bannerUrl}
                  url={`/negocio/${activeSelectedBusiness.id}`}
                  businessName={activeSelectedBusiness.name}
                />
                <Breadcrumbs
                  items={[
                    homeBreadcrumb,
                    { label: activeSelectedBusiness.name, href: `#negocio/${activeSelectedBusiness.id}` },
                  ]}
                />
                <BusinessDetailView
                  business={activeSelectedBusiness}
                  onBack={() => {
                    setSelectedBusiness(null);
                    setCurrentView('home');
                  }}
                  openProductCustomizer={handleOpenProductCustomizer}
                />
              </>
            )}

            {currentView === 'orders' && (
              <>
                <SeoHead
                  title="Mis pedidos"
                  description="Historial y estado de tus pedidos en PideYa."
                  type="website"
                />
                <OrdersView />
              </>
            )}

            {currentView === 'business-dashboard' && (
              <>
                <SeoHead
                  title="Panel de negocio"
                  description="Gestiona tu comercio, carta y pedidos desde el panel de negocio de PideYa."
                  type="website"
                />
                {canAccessBusinessDashboard ? (
                  <BusinessDashboard initialBusinessId={selectedBusiness?.id} />
                ) : (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-800">
                    No tienes permisos para abrir el dashboard de negocio con este usuario.
                  </div>
                )}
              </>
            )}

            {currentView === 'courier-dashboard' && (
              <>
                <SeoHead
                  title="Panel de repartidor"
                  description="Gestiona tus entregas y disponibilidad desde el panel de repartidor de PideYa."
                  type="website"
                />
                {canAccessCourierDashboard ? (
                  <CourierDashboard />
                ) : (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-800">
                    No tienes permisos para abrir el dashboard de repartidor con este usuario.
                  </div>
                )}
              </>
            )}

            {currentView === 'admin-dashboard' && (
              <>
                <SeoHead
                  title="Superadministración"
                  description="Panel de superadministración de PideYa: gestión de comercios, repartidores y categorías."
                  type="website"
                />
                {canAccessAdminDashboard ? (
                  <AdminDashboard onNavigateToBusiness={(bizId) => {
                    setSelectedBusiness(businesses.find(b => b.id === bizId) || null);
                    setCurrentView('business-dashboard');
                  }} />
                ) : (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-800">
                    Solo el usuario Superadmin puede acceder a este dashboard.
                  </div>
                )}
              </>
            )}

            {currentView === 'juegos' && selectedGameId ? (
              <GameDetailView
                currentUser={currentUser}
                gameId={selectedGameId}
                onBack={() => {
                  setSelectedBusiness(null);
                  // Un paso atrás: si la ficha se abrió desde la portada, el
                  // historial devuelve a ella sin dejar entradas muertas.
                  if (goBackInPlayHistory()) return;
                  setSelectedGameId(null);
                  setCurrentView('home');
                }}
                onOpenGame={(game) => {
                  setSelectedGameId(null);
                  setActiveGameId(game.id);
                  setCurrentView('juego-activo');
                }}
                onRequestLogin={() => setAuthModalOpen(true)}
              />
            ) : currentView === 'juegos' ? (
              <GameHub
                onOpenGame={(game) => {
                  setSelectedGameId(game.id);
                  setCurrentView('juegos');
                }}
                onRequestLogin={() => setAuthModalOpen(true)}
              />
            ) : (
              <>
                {currentView === 'juegos' && !currentUser && !sessionChecked && (
                  <GamesLoadingFallback />
                )}
              </>
            )}

            {/* Juego activo a pantalla completa */}
            {currentView === 'juego-activo' && activeGameId && currentUser && (
              <GamePlayer
                gameId={activeGameId}
                onClose={() => {
                  // Un paso atrás: recupera la ficha del juego desde la que se
                  // jugó en lugar de saltar a la portada de PideYa Play.
                  if (goBackInPlayHistory()) return;
                  setSelectedGameId(activeGameId);
                  setActiveGameId(null);
                  setCurrentView('juegos');
                }}
              />
            )}
          </>
        )}
        </Suspense>
      </main>

      {/* Acceso a PideYa Play: las portadas se muestran sólo dentro de #juegos. */}
      <Suspense fallback={null}>
      {!isLoading && !pageError && currentView !== 'juegos' && currentView !== 'juego-activo' && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <GameCardsRow
            onOpenGames={() => {
              setSelectedBusiness(null);
              setSelectedGameId(null);
              setActiveGameId(null);
              setCurrentView('juegos');
            }}
          />
        </div>
      )}

      {/* Product Customizer Modal */}
      <ProductCustomizerModal
        product={customizerProduct}
        businessId={customizerBizId}
        isOpen={!!customizerProduct}
        onClose={() => {
          setCustomizerProduct(null);
          setCustomizerBizId(null);
        }}
      />

      {/* Shopping Cart Drawer */}
      <CartDrawer
        isOpen={cartOpen}
        onClose={() => setCartOpen(false)}
        onOrderSuccess={(orderId) => {
          setCurrentView('orders');
        }}
        openAuthModal={() => setAuthModalOpen(true)}
      />

      {/* Auth & Gmail Verification Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
      />

      {/* Editor de avatar desde la cabecera */}
      <AvatarEditorModal
        isOpen={avatarModalOpen}
        onClose={() => setAvatarModalOpen(false)}
      />

      {/* Enlace de recuperación de contraseña desde el superadmin */}
      {resetToken && (
        <ResetPasswordView
          token={resetToken}
          onClose={() => {
            setResetToken(null);
            history.replaceState(null, '', window.location.pathname + window.location.search);
          }}
          onSuccess={() => {
            setResetToken(null);
            history.replaceState(null, '', window.location.pathname + window.location.search);
            setAuthModalOpen(true);
          }}
        />
      )}
      </Suspense>

      {/* Footer */}
      <footer className="border-t border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 py-8 transition-colors mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col items-center gap-4 text-xs text-stone-500 dark:text-stone-400">
          <div className="flex w-full flex-col items-center justify-between gap-4 lg:flex-row">
            <div className="flex items-center space-x-2 flex-wrap sm:flex-nowrap lg:flex-nowrap">
              <ProjectLogo variant="badge" className="h-6 sm:h-8 w-auto max-w-[90px] sm:max-w-[150px]" />
              <span className="font-bold text-stone-800 dark:text-stone-200 text-sm sm:text-base">PideYa</span>
              <span className="hidden sm:inline text-stone-600 dark:text-stone-400 text-[10px] sm:text-xs">
                • Valle del Tiétar (Ávila)
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-y-2 space-x-4">
              <span>Verificación por correo</span>
              <span>Integración con Google Calendar</span>
              <span>Pagos en modo de prueba</span>
              <div className="flex items-center gap-1 text-[10px] text-stone-500 dark:text-stone-500">
                <a
                  href="#contacto"
                  className="font-semibold text-stone-700 underline underline-offset-2 hover:text-[#FF4E00] dark:text-stone-200"
                >
                  Contáctame
                </a>
                <span className="text-stone-400">|</span>
                <a
                  href="#terminos-clientes"
                  className="font-semibold text-stone-700 underline underline-offset-2 hover:text-[#FF4E00] dark:text-stone-200"
                >
                  Términos clientes
                </a>
                <span className="text-stone-400">|</span>
                <a
                  href="#politica-privacidad"
                  className="font-semibold text-stone-700 underline underline-offset-2 hover:text-[#FF4E00] dark:text-stone-200"
                >
                  Privacidad
                </a>
                <span className="text-stone-400">|</span>
                <a
                  href="#politica-cookies"
                  className="font-semibold text-stone-700 underline underline-offset-2 hover:text-[#FF4E00] dark:text-stone-200"
                >
                  Cookies
                </a>
              </div>
              <button
                onClick={() => {
                  setPageError('Simulación intencionada de error del servidor para validar la página de error personalizada.');
                }}
                className="text-stone-400 hover:text-stone-600 underline text-[11px]"
              >
                Probar página de error
              </button>
            </div>
          </div>
        </div>
      </footer>

    </div>
  );
}
