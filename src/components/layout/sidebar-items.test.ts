import { APP_SIDEBAR_ITEMS, isSidebarItemVisible } from "./appSidebarItems";

describe("sidebar Reconstructed Papers entry", () => {
  const reconItem = APP_SIDEBAR_ITEMS.find(
    (item) => item.href === "/admin/reconstructed-papers",
  );

  it("exists in the Admin section, moderator and founder only", () => {
    expect(reconItem).toBeDefined();
    expect(reconItem?.label).toBe("Reconstructed Papers");
    expect(reconItem?.roles).toEqual(["moderator", "founder"]);
  });

  it("shows to founder and moderator by role", () => {
    expect(isSidebarItemVisible(reconItem!, "founder", false)).toBe(true);
    expect(isSidebarItemVisible(reconItem!, "moderator", false)).toBe(true);
  });

  it("does not leak to a verification admin or a student", () => {
    expect(isSidebarItemVisible(reconItem!, "verification_admin", false)).toBe(
      false,
    );
    expect(isSidebarItemVisible(reconItem!, "student", false)).toBe(false);
    expect(isSidebarItemVisible(reconItem!, "student", true)).toBe(false);
  });

  it("does not leak other admin items to a verification admin", () => {
    const manageUsers = APP_SIDEBAR_ITEMS.find(
      (item) => item.href === "/admin/users",
    );
    expect(isSidebarItemVisible(manageUsers!, "verification_admin", false)).toBe(
      false,
    );
  });

  it("exam timetable is public, not an admin item", () => {
    const timetable = APP_SIDEBAR_ITEMS.find(
      (item) => item.href === "/exam-timetable",
    );
    expect(timetable).toBeDefined();
    expect(timetable?.label).toBe("Exam Timetable");
    expect(timetable?.roles).toBeUndefined();
    expect(isSidebarItemVisible(timetable!, "student", false)).toBe(true);
    expect(isSidebarItemVisible(timetable!, "verification_admin", false)).toBe(
      true,
    );
    expect(isSidebarItemVisible(timetable!, "user", false)).toBe(true);
  });

  it("shows public items to everyone", () => {
    const home = APP_SIDEBAR_ITEMS.find((item) => item.href === "/");
    expect(isSidebarItemVisible(home!, "student", false)).toBe(true);
    expect(isSidebarItemVisible(home!, "user", false)).toBe(true);
  });
});
