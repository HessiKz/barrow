/** Shared shapes and query keys for support tickets (used by the list, new ticket and thread pages). */
export type Ticket = {
  id: string;
  subject: string;
  status: 'open' | 'answered' | 'closed' | string;
  createdAt: string;
};

export type TicketMessage = {
  id?: string;
  /** 'admin' for the support team; anything else is the account owner. */
  role: string;
  message: string;
  createdAt?: string;
};

export const TICKETS_KEY = ['tickets'] as const;
export const ticketMessagesKey = (id: string) => ['ticket', id, 'messages'] as const;

/** Public support contact from GET /api/support. Both values are "" until an admin sets them. */
export type SupportContact = {
  phone?: string;
  hours?: string;
};

export const SUPPORT_CONTACT_KEY = ['support-contact'] as const;
