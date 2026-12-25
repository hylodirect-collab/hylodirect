export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TicketSenderRole = 'customer' | 'seller' | 'admin';

export interface TicketMessage {
  id: string;
  senderUid: string;
  senderRole: TicketSenderRole;
  senderName: string;
  text: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  ticketNo: string;
  orderId: string;
  shortOrderNo: string;
  storeId: string;
  storeOwnerUid: string;
  storeName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  orderStatusSnapshot?: string;
  category: string;
  description: string;
  photoUrl?: string;
  status: TicketStatus;
  priority: TicketPriority;
  messages: TicketMessage[];
  resolutionNote?: string;
  resolvedAt?: string;
  resolvedBy?: string;
  createdAt: string;
  updatedAt: string;
}
