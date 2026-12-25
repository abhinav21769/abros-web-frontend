export const MIN_PASSWORD_LENGTH = 10;

export const ROLES = [
  { id: "viewer", label: "Viewer", hint: "Can look at everything, but not change it" },
  { id: "admin", label: "Admin", hint: "Can do everything, including adding people" },
];

export const roleLabel = (id) => ROLES.find((role) => role.id === id)?.label || "Admin";

function newPasswordError(password) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  // The server cannot use more than this, so the rest would protect nothing.
  if (new TextEncoder().encode(password).length > 72) return "Use 72 characters or fewer.";
  return "";
}

const found = (errors) =>
  Object.fromEntries(Object.entries(errors).filter(([, message]) => message));

export function passwordChangeErrors({ currentPassword, newPassword, repeated }) {
  return found({
    currentPassword: !currentPassword && "Enter your current password.",
    newPassword:
      newPasswordError(newPassword) ||
      (newPassword === currentPassword && "Choose one that is different from the current one."),
    repeated: repeated !== newPassword && "This is not the same as the new password.",
  });
}

export const personForm = (person) => ({
  name: person?.name || "",
  username: person?.username || "",
  role: person?.role || "viewer",
  isActive: person ? String(person.isActive) : "true",
  password: "",
});

export function personErrors(form, person) {
  return found({
    username: form.username.trim().length < 3 && "Use at least 3 characters.",
    // For someone who has an account an empty box means "leave it as it is".
    password: (!person || form.password) && newPasswordError(form.password),
  });
}

/** What the server needs: for someone who has an account only what may change. */
export function personFromForm(form, person) {
  const password = form.password ? { password: form.password } : {};
  const shared = { name: form.name.trim(), role: form.role, ...password };
  return person
    ? { ...shared, isActive: form.isActive === "true" }
    : { ...shared, username: form.username.trim() };
}
