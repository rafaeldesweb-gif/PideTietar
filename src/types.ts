// Types for PideYa Delivery Platform

export type UserRole = 
  | 'CLIENT' 
  | 'BUSINESS_ADMIN' 
  | 'PLATFORM_COURIER' 
  | 'BUSINESS_COURIER' 
  | 'SUPERADMIN';

export type CourierPaymentMode = 'BUSINESS' | 'CLIENT' | 'SPLIT';

export interface CourierBusinessSettings {
  courierRateCents: number;
  courierTicketThresholdCents: number;
  courierDiscountEnabled: boolean;
  courierDiscountPercentage: number;
  courierPaymentMode: CourierPaymentMode;
  courierClientSharePercentage: number;
}

export interface User {
  id: string;
  username?: string;
  name: string;
  email: string;
  password?: string;
  phone?: string;
  address?: string;
  localityId?: string;
  dni?: string; // DNI o NIE del repartidor
  accountNumber?: string;
  courierRateCents?: number;
  courierTicketThresholdCents?: number;
  courierDiscountEnabled?: boolean;
  courierDiscountPercentage?: number;
  courierBusinessSettings?: Record<string, CourierBusinessSettings>;
  role: UserRole;
  businessId?: string; // If bound to a business
  isEmailVerified: boolean;
  addresses: Address[];
  createdAt: string;
  avatarUrl?: string;
  sessionStartedAt?: string;
  subscriptionPlan?: 'FREE' | 'PRO_MONTHLY' | 'PREMIUM_PARTNER';
  subscriptionStatus?: 'active' | 'inactive' | 'past_due';
  courierProfile?: {
    businessIds: string[];
    localityIds: string[];
    isOnline: boolean;
    isReceivingDeliveries?: boolean;
    confirmation: 'PENDING' | 'BUSINESS_EMAIL' | 'SUPERADMIN';
  };
}

export interface Address {
  id: string;
  label: string; // e.g. 'Casa', 'Trabajo'
  street: string;
  locality: string;
  postalCode: string;
  coordinates: { lat: number; lng: number };
  reference?: string;
  isDefault?: boolean;
}

/** Devuelve la dirección de entrega como texto plano, ya sea un Address o un string. */
export function getDeliveryAddressString(addr: Address | string | undefined): string {
  if (!addr) return '';
  if (typeof addr === 'string') return addr;
  return `${addr.street}, ${addr.locality}`;
}

export interface Locality {
  id: string;
  name: string;
  postalCode: string;
  coordinates: { lat: number; lng: number };
  active: boolean;
  coverImage?: string;
}

export interface BusinessCategory {
  id: string;
  name: string;
  slug: string;
  iconName: string;
  imageUrl?: string;
  showIngredients: boolean;
  showRemovableIngredients: boolean;
  showAdditionalIngredients: boolean;
}

export interface BusinessHours {
  dayOfWeek: number; // 0=Sunday, 1=Monday, etc.
  openTime: string; // "13:00"
  closeTime: string; // "23:30"
  isOpen: boolean;
}

// Credenciales del propietario que se crean junto al negocio (sólo puede
// hacerlo el superadmin). La clave se envía una sola vez: el backend guarda
// el hash y el propietario puede cambiarla después desde su perfil.
export interface BusinessOwnerInput {
  username: string;
  fullName: string;
  email: string;
  password: string;
  termsAccepted?: boolean;
  termsVersion?: string;
}

export interface Business {
  id: string;
  name: string;
  legalName: string;
  cif: string;
  accountNumber?: string;
  category: string;
  localityId: string;
  address: string;
  phone: string;
  email: string;
  coordinates: { lat: number; lng: number };
  rating: number;
  reviewCount: number;
  estimatedTimeMin: number;
  estimatedTimeMax: number;
  deliveryFeeCents: number;
  minOrderCents: number;
  discountEnabled: boolean;
  discountPercentage: number;
  bannerUrl: string;
  logoUrl: string;
  isShiftOpen: boolean; // Active operational shift
  deliveryModes: ('OWN_COURIER' | 'PLATFORM_COURIER' | 'PICKUP')[];
  hasOnlineCourier?: boolean;
  onlineCourierAvatarUrl?: string;
  courierDeliveryFeeCents?: number;
  deliveryRadiusKm: number;
  status: 'APPROVED' | 'PENDING' | 'SUSPENDED';
  schedule: BusinessHours[];
  featuredProducts?: Product[];
  managerName?: string;
  managerDni?: string;
  /** ID de la cuenta del propietario en app_users (vacío en negocios antiguos). */
  ownerUserId?: string;
}

export interface Allergen {
  id: string;
  name: string;
  icon: string;
}

export interface Option {
  id: string;
  name: string;
  priceCents: number;
}

export interface OptionGroup {
  id: string;
  name: string;
  required: boolean;
  minChoices: number;
  maxChoices: number;
  options: Option[];
}

export interface ProductExtraIngredient {
  name: string;
  priceCents: number;
}

export interface Product {
  id: string;
  businessId: string;
  localityId?: string;
  categoryId: string;
  name: string;
  description: string;
  tag?: string;
  ingredients?: string[];
  priceCents: number; // Stored in cents (e.g., 850 = 8.50€)
  taxPercentage: number;
  imageUrl: string;
  isAvailable: boolean;
  isSoldOut?: boolean;
  removableIngredients?: string[];
  additionalIngredients?: ProductExtraIngredient[];
  optionGroups?: OptionGroup[];
  allergens?: string[];
  salesCount?: number;
  rating?: number;
  ratingCount?: number;
}

export interface CartItemOptionSelected {
  groupName: string;
  optionName: string;
  priceCents: number;
}

export interface CartItem {
  cartItemId: string; // Unique instance ID
  product: Product;
  quantity: number;
  removedIngredients: string[];
  selectedOptions: CartItemOptionSelected[];
  customerNote?: string;
  itemPriceCents: number;
}

export interface Cart {
  businessId: string;
  items: CartItem[];
  customerNote?: string;
}

export type OrderStatus = 
  | 'PENDING_PAYMENT' 
  | 'PAID' 
  | 'NEW' 
  | 'ACCEPTED' 
  | 'PREPARING' 
  | 'READY' 
  | 'ASSIGNED' 
  | 'PICKED_UP' 
  | 'DELIVERED' 
  | 'CANCELLED' 
  | 'REJECTED' 
  | 'REFUNDED';

export interface OrderStatusHistoryItem {
  status: OrderStatus;
  timestamp: string;
  note?: string;
  changedByRole: string;
}

export interface OrderItemSnapshot {
  productId: string;
  productName: string;
  unitPriceCents: number;
  taxPercentage: number;
  quantity: number;
  removedIngredients: string[];
  selectedOptions: CartItemOptionSelected[];
  customerNote?: string;
  totalCents: number;
}

export interface Order {
  id: string;
  orderNumber: string; // User-facing readable ID e.g. #PT-7824
  businessId: string;
  businessName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  deliveryType: 'DELIVERY' | 'PICKUP';
  deliveryAddress?: Address | string;
  scheduledTime?: string; // or 'ASAP'
  items: OrderItemSnapshot[];
  
  // Ledger breakdown in cents
  subtotalCents: number;
  deliveryFeeCents: number;
  platformFeeCents: number; // 5% subtotal + 20% delivery
  businessDiscountCents?: number;
  courierDiscountCents?: number;
  businessPayoutCents: number;
  courierPayoutCents: number;
  tipCents: number;
  totalCents: number;

  status: OrderStatus;
  statusHistory: OrderStatusHistoryItem[];
  
  paymentMethod: 'STRIPE' | 'PAYPAL' | 'CASH_ON_DELIVERY';
  paymentStatus: 'PAID' | 'PENDING' | 'REFUNDED';
  paymentTransactionId?: string;

  courierId?: string;
  courierName?: string;
  courierPhone?: string;
  courierAvatarUrl?: string;
  courierPaymentMode?: CourierPaymentMode;
  courierClientSharePercentage?: number;
  deliveryPin: string; // e.g. "4921" for secure proof of delivery

  calendarEventId?: string; // Synced to Google Calendar
  gmailNotifiedAt?: string;
  reviewRequested?: boolean;
  reviewScore?: number;
  reviewedAt?: string;

  createdAt: string;
  updatedAt: string;
}

export interface Shift {
  id: string;
  businessId: string;
  openedAt: string;
  closedAt?: string;
  openedByUserId: string;
  closedByUserId?: string;
  totalOrders: number;
  totalSalesCents: number;
  totalPlatformCommissionCents: number;
  totalDeliveryCostCents: number;
  isActive: boolean;
}

export interface Courier {
  id: string;
  userId: string;
  name: string;
  phone: string;
  vehicleType: 'PATINETE' | 'BICICLETA' | 'MOTO' | 'COCHE';
  isAvailable: boolean;
  type: 'PLATFORM' | 'BUSINESS_BOUND';
  boundBusinessId?: string;
  currentLocalityId: string;
  todayDeliveriesCount: number;
  todayEarningsCents: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  tier: 'FREE' | 'PRO_MONTHLY' | 'PREMIUM_PARTNER';
  priceEur: number;
  interval: 'month';
  description: string;
  features: string[];
  stripePriceId?: string;
  paypalPlanId?: string;
}

export interface AuditLog {
  id: string;
  action: string;
  userId: string;
  userEmail: string;
  details: string;
  timestamp: string;
}

export interface GameScore {
  id: string;
  userId: string;
  gameId: string;
  score: number;
  levelReached: number;
  playedAt: string;
  createdAt: string;
}

export interface GameScoreSummary {
  game: string;
  bestScore: number;
  bestLevel: number;
  gamesPlayed: number;
  lastScore: number | null;
  lastLevel: number | null;
  lastPlayedAt: string | null;
}

export interface GameLeaderboardEntry {
  position: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  score: number;
  levelReached: number;
  playedAt: string | null;
  /** Total obtenido en la partida más reciente de este jugador. */
  lastScore: number | null;
  /** Nivel alcanzado en la partida más reciente. */
  lastLevelReached: number | null;
  /** Indica que el jugador ya completó todos los niveles del juego. */
  champion: boolean;
}

export interface GameLeaderboard {
  game: string;
  leaders: GameLeaderboardEntry[];
  me: GameLeaderboardEntry | null;
}
