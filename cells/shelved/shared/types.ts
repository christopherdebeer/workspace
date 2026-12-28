export type ReadingState = 'unread' | 'reading' | 'read' | 'want' | 'dnf';
export type Availability = 'private' | 'ask' | 'lend' | 'pass';

export interface Edition {
  metadataVersion?: number;
  workId?: string;
  isbn: string;
  title: string;
  authors: string[];
  coverUrl?: string;
  publisher?: string;
  publishedDate?: string;
  genres?: string[];
  /** How thick to draw its spine. */
  pages?: number;
}

/**
 * A live commitment on a copy: someone has been accepted for it.
 *
 * `availability` is the owner's standing INTENT ("I'd lend this"), which is a
 * different thing from whether the book is free right now. Conflating them is
 * what let an accepted copy stay in the discover index, so two readers could
 * both be accepted for the same physical book.
 */
export interface Loan {
  requestId: string;
  /** The other reader — who is receiving it, or has it. */
  withId: string;
  /** Whether the book is expected back. */
  kind: 'lend' | 'pass';
  status: 'reserved' | 'in-transit' | 'held' | 'returning';
  since: string;
}

export interface BookCopy extends Edition {
  id: string;
  ownerId: string;
  /**
   * Filled in from the reader's `UserBook` when a copy is read. Where they are
   * with a book is about the book, so it is kept once however many copies they
   * own. What is stored here is only a fallback for books added before that.
   */
  readingState: ReadingState;
  /** The owner's standing intent. Not "is it free" — see `loan`. */
  availability: Availability;
  /** Set while a request is live. Absent means the copy is actually free. */
  loan?: Loan;
  condition?: 'new' | 'very-good' | 'good' | 'fair';
  note?: string;
  /** The owner's own pictures of this copy. Others see them only while it is on offer. */
  photos?: Partial<Record<PhotoKind, PhotoRef>>;
  addedAt: string;
  updatedAt: string;
}

export type PhotoKind = 'spine' | 'cover';
/** `id` changes with every new picture, so a stored one can be kept for good. */
export interface PhotoRef {
  id: string;
  /** Width over height. */
  ratio: number;
  /** Taken since readers were told that others may see it. Older ones were promised privacy. */
  shown?: true;
}
export interface Photo { copyId: string; kind: PhotoKind; id: string; /** Base64 JPEG. */ data: string }

export type Pose = 'spine' | 'face' | 'flat';
export interface Shelf { id: string; name: string; books: string[] }
export interface ShelfLayout {
  /** Counts saves; a save must name the one it was made from. */
  version: number;
  shelves: Shelf[];
  /** Books not standing spine out. */
  pose: Record<string, Exclude<Pose, 'spine'>>;
}

export interface AddBookInput extends Edition {
  readingState?: ReadingState;
  availability?: Availability;
  condition?: BookCopy['condition'];
  note?: string;
}

export interface DiscoverCopy extends Edition {
  id: string;
  shelfId: string;
  shelfLabel: string;
  availability: Exclude<Availability, 'private'>;
  condition?: BookCopy['condition'];
  addedAt: string;
}

export type UserBookState = ReadingState;

export interface Work {
  id: string;
  title: string;
  authors: string[];
  coverUrl?: string;
  genres?: string[];
  firstPublished?: string;
  editionIsbns: string[];
}

export interface UserBook {
  workId: string;
  state: UserBookState;
  work: Work;
  createdAt: string;
  updatedAt: string;
}

/** A book found by title. No ISBN: the catalogue cannot tell which edition is in your hand. */
export type FoundBook = Pick<Edition, 'title' | 'authors' | 'coverUrl' | 'publishedDate' | 'pages'>;

export interface PublicProfile {
  id: string;
  handle: string;
  displayName: string;
  bio?: string;
  location?: string;
  favouriteGenres?: string[];
  joinedAt: string;
}

export interface SocialGraph {
  profile: PublicProfile;
  following: PublicProfile[];
  followers: PublicProfile[];
}

export interface AvailabilityNotification {
  id: string;
  type: 'available';
  workId: string;
  copyId: string;
  title: string;
  coverUrl?: string;
  shelfLabel: string;
  read: boolean;
  createdAt: string;
}

/** A reader's page. Their shelves hold only what is on offer, and go unnamed:
 *  names describe a home, and a gap would say that something is hidden. */
export interface ReaderView {
  profile: PublicProfile;
  books: Array<DiscoverCopy & Pick<BookCopy, 'photos'>>;
  shelves: Array<{ books: string[] }>;
  pose: Record<string, Pose>;
}

export interface PublicBookView {
  work: Work;
  copies: DiscoverCopy[];
  userBook?: UserBook;
}

export interface LoanMessage {
  from: 'owner' | 'requester';
  text: string;
  at: string;
}

/** A request as one of its two readers sees it. */
export interface LoanView extends BorrowRequest {
  side: 'owner' | 'requester';
  /** The other reader. `account` is their parc.land sign-in, which unlike a
   *  display name nobody else can take. */
  other: { account: string; profileId: string; name: string; location?: string };
}

export interface HomeParts {
  books: BookCopy[];
  loans: LoanView[];
  social: SocialGraph;
  userBooks: UserBook[];
  notifications: AvailabilityNotification[];
  browse: DiscoverCopy[];
  shelves: ShelfLayout;
  /** Email this reader when a loan needs them. */
  loanEmails: boolean;
  /** Whether others see the reader's photos of books they are offering. */
  showPhotos: boolean;
}

/** Each part loads on its own. One that failed is absent and named in `failed`. */
export type HomeView = Partial<HomeParts> & { failed: Array<keyof HomeParts> };

export interface BorrowRequest {
  id: string;
  copyId: string;
  title: string;
  coverUrl?: string;
  requesterId: string;
  ownerId: string;
  /**
   * The lifecycle used to stop at `accepted`, with no transition out of it, so
   * a posted book stayed "accepted" forever and the copy never came back.
   * `shipped`/`delivered` are the journey; `returned` closes a lend;
   * `completed` is terminal for both kinds.
   */
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'shipped' | 'delivered' | 'returned' | 'completed';
  /** When the owner said yes, if they did. */
  acceptedAt?: string;
  deliveryMethod: 'local' | 'post';
  /** Expected back, or theirs to keep. Settled when the owner accepts. */
  kind?: Loan['kind'];
  /** The note sent with the request. Anything said after it is in `messages`. */
  message?: string;
  messages?: LoanMessage[];
  /** When each reader last looked, so an unread message can be pointed out. */
  seen?: { owner?: string; requester?: string };
  /** The day the owner would like it back, YYYY-MM-DD. */
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShippingProviderStatus {
  provider: 'shippo';
  configured: boolean;
  mode: 'test' | 'live' | 'unconfigured';
  canConfigure?: boolean;
}

export interface ShippingAddress {
  name: string;
  street1: string;
  street2?: string;
  city: string;
  postcode: string;
  country: 'GB';
  email?: string;
  phone?: string;
}

export interface ShippingRate {
  id: string;
  provider: string;
  service: string;
  amount: string;
  currency: string;
  estimatedDays?: number;
  duration?: string;
}

export interface ShipmentRecord {
  id: string;
  requestId: string;
  provider: 'shippo';
  direction: 'outbound' | 'return';
  status: 'quoted' | 'label-created' | 'pre-transit' | 'in-transit' | 'delivered' | 'returned' | 'failed';
  rateId?: string;
  carrier?: string;
  service?: string;
  amount?: string;
  currency?: string;
  labelUrl?: string;
  qrCodeUrl?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  createdAt: string;
  updatedAt: string;
}
