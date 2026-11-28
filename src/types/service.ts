export type ServicePriority = 'Low' | 'Medium' | 'High' | 'Critical';

export type ServiceTicketStatus =
  | 'New'
  | 'Assigned'
  | 'In Progress'
  | 'Waiting for Parts'
  | 'Resolved'
  | 'Closed';

export const SERVICE_PRIORITIES: ServicePriority[] = ['Low', 'Medium', 'High', 'Critical'];

export const SERVICE_TICKET_STATUSES: ServiceTicketStatus[] = [
  'New',
  'Assigned',
  'In Progress',
  'Waiting for Parts',
  'Resolved',
  'Closed',
];

export interface ServiceTicket {
  id: string;
  ticketNumber: string;
  customerId: string | null;
  customerName: string;
  equipment: string;
  siteAddress: string;
  complaintDate: string;
  complaintDescription: string;
  priority: ServicePriority;
  assignedEngineer: string;
  targetResolutionDate: string | null;
  status: ServiceTicketStatus;
  diagnosis: string;
  workPerformed: string;
  materialsUsed: string;
  recommendations: string;
  technicianSignature: string;
  customerAcknowledgement: string;
  resolvedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}
