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
  status: 'reserved' | 'held' | 'returning';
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
  /** The owner's own rating, filled in from the same place. */
  rating?: number;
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
  /** One to five. Unlike the rest of this, people in their groups see it. */
  rating?: number;
  work: Work;
  createdAt: string;
  updatedAt: string;
}

/** What someone in the reader's groups gave a book. */
export interface PeerRating { profileId: string; name: string; rating: number; at: string }
/** A book as it is shown beside a rating. Nobody need be offering it. */
export interface RatedBook extends Pick<Work, 'title' | 'authors' | 'coverUrl'> { workId: string; ratings: PeerRating[] }

/** A book found by title. No ISBN: the catalogue cannot tell which edition is in your hand. */
export type FoundBook = Pick<Edition, 'title' | 'authors' | 'coverUrl' | 'publishedDate' | 'pages'>;

export interface PublicProfile {
  id: string;
  /** Their parc.land username, which is unique and cannot be changed here. */
  handle: string;
  /** What they like to be called. Their username until they say. */
  displayName: string;
  bio?: string;
  location?: string;
  favouriteGenres?: string[];
  joinedAt: string;
}

/** A group as its members see it. */
export interface GroupView {
  id: string;
  name: string;
  /** What its invite link ends with. Any member may pass it on. */
  code: string;
  /** Whether the reader looking runs it. */
  mine: boolean;
  /** Profile id of whoever does. */
  runBy: string;
  members: PublicProfile[];
}

/** What an invite link shows before joining. */
export interface InviteView { name: string; runBy: string; members: number }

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
  /** Books they have read and rated, on offer or not. */
  rated: RatedBook[];
}

export interface PublicBookView {
  work: Work;
  /** From the reader's groups, not themselves. */
  ratings: PeerRating[];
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
  /** They said "not now" when asked what they made of it. Only ever told to them. */
  unasked?: boolean;
  /** Why the owner cannot say yes to this just now: they have made the book
   *  private, or no longer share a group with whoever asked. */
  stuck?: 'private' | 'apart';
  /** The other reader. `account` is their parc.land sign-in, which unlike a
   *  display name nobody else can take. */
  other: { account: string; profileId: string; name: string; location?: string };
}

export interface HomeParts {
  books: BookCopy[];
  loans: LoanView[];
  profile: PublicProfile;
  groups: GroupView[];
  /** What people in their groups have read and rated, best first. */
  ratings: RatedBook[];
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
  /** The book the copy is of. Missing on loans finished before this was kept. */
  workId?: string;
  title: string;
  coverUrl?: string;
  requesterId: string;
  ownerId: string;
  /**
   * `delivered` is handed over; `returned` is the borrower saying a lend is
   * back, and `completed` ends either kind.
   */
  status: 'pending' | 'accepted' | 'declined' | 'cancelled' | 'delivered' | 'returned' | 'completed';
  /** When the owner said yes, if they did. */
  acceptedAt?: string;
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

