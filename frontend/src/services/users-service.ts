import { apiRequest } from "./api-client";

export function createTeacher(data: {
  name: string;
  email: string;
  department: string;
  employeeId: string;
  designation: string;
  specialization: string;
  password?: string;
  dateOfBirth?: string;
  weddingDate?: string;
  phone?: string;
  role?: string;
  permissions?: string[];
}) {
  return apiRequest("/users/teacher", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function createStudent(data: any) {
  return apiRequest("/users/student", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getAllUsers(): Promise<any[]> {
  return apiRequest<any[]>("/users", {
    headers: {
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    },
  });
}

/**
 * Staff directory (same data, no credentials). Available to teachers too —
 * use this on any screen teachers can open (chat, results, transport, alumni,
 * dashboard home). getAllUsers() stays admin-only.
 */
export function getUsersDirectory(): Promise<any[]> {
  return apiRequest<any[]>("/users/directory", {
    headers: {
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Pragma": "no-cache",
      "Expires": "0",
    },
  });
}

export function deleteUser(id: string) {
  return apiRequest(`/users/${id}`, {
    method: "DELETE",
  });
}

export function updateUserStatus(id: string, status: string) {
  return apiRequest(`/users/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
}


export function updateUserName(id: string, name: string) {
  return apiRequest(`/users/${id}/profile`, {
    method: "PATCH",
    body: JSON.stringify({ name }),
  });
}

/** Pass null to remove the user from their role group. */
export function assignRoleGroup(userId: string, roleGroupId: string | null) {
  return apiRequest(`/role-groups/${userId}/assign`, {
    method: "PATCH",
    body: JSON.stringify({ roleGroupId }),
  });
}
