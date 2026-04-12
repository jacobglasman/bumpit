export const isGeometricDefaultAvatar = (avatarUrl = "") => avatarUrl.includes("api.dicebear.com");

export const resolveAvatarUrl = (avatarUrl = "") => {
  if (!avatarUrl) return "";
  if (isGeometricDefaultAvatar(avatarUrl)) return "";
  return avatarUrl;
};
