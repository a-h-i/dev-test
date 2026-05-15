import { RequestStatus } from "../generated/prisma/client";

export function mapLinearStateToStatus(stateType: string): RequestStatus {
  switch (stateType) {
    case "triage":
    case "backlog":
    case "unstarted":
      return RequestStatus.PENDING;
    case "started":
      return RequestStatus.IN_PROGRESS;
    case "completed":
      return RequestStatus.DONE;
    case "cancelled":
      return RequestStatus.CANCELLED;
    default:
      return RequestStatus.PENDING;
  }
}