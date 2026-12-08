export type AppView = 'add' | 'wishlist' | 'mom' | 'tracking';

export interface Wishlist {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  shareCode: string;
  hasPurchaseActivity: boolean;
  lastPurchaseAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WishlistItem {
  id: string;
  wishlistId: string;
  ownerId: string;
  title: string;
  price: number;
  currency: string;
  imageUrl: string;
  productUrl: string;
  storeName: string;
  storeDomain: string;
  isTopWish: boolean;
  quantity: number;
  variantId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryAddress {
  firstName: string;
  lastName: string;
  streetAddress: string;
  postalCode: string;
  city: string;
  lat: number;
  lng: number;
}

export interface TrackingEvent {
  timestamp: string;
  description: string;
  location: string;
}

export type ShipmentStatus =
  | 'pending'
  | 'label_created'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'exception';

export interface ShipmentRecord {
  id: string;
  orderId: string;
  buyerId: string;
  shopDomain: string;
  shopName: string;
  carrier: string;
  trackingNumber: string;
  status: ShipmentStatus;
  statusLabel: string;
  lastLocation: string;
  currentLat: number;
  currentLng: number;
  originLat?: number;
  originLng?: number;
  trackingUrl: string;
  itemTitles: string[];
  events: TrackingEvent[];
  isArchived: boolean;
  apiConfigured?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrderRecord {
  id: string;
  buyerId: string;
  wishlistId: string;
  wishlistTitle: string;
  recipientFirstName: string;
  recipientLastName: string;
  streetAddress: string;
  postalCode: string;
  city: string;
  destinationLat: number;
  destinationLng: number;
  signatureSvgPath: string;
  totalAmount: number;
  currency: string;
  itemCount: number;
  isArchived: boolean;
  status: 'ordered' | 'in_transit' | 'out_for_delivery' | 'delivered';
  createdAt: string;
  updatedAt: string;
}

export interface ShopGroup {
  shopDomain: string;
  shopName: string;
  items: WishlistItem[];
  subtotal: number;
  completed: boolean;
  trackingNumber: string;
  carrier: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
}
