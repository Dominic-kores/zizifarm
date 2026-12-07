import { db } from "../config/db.js";

import {
  activeMembership,
} from "../middleware/security.js";

// Record an operation and notify relevant farm members.
//
// extraUsers allows us to notify a specific worker,
// for example when a new task is assigned.
export async function activity(req, action, extraUsers = []) {
  try {
    const recipients = await db.$transaction(async (tx) => {
      // Store the activity for Remote Owner Mode.
      await tx.activityLog.create({
        data: {
          farmId: req.farmId,
          actorId: req.user?.id || null,
          action,
        },
      });

      // Owners, managers and explicitly selected users
      // receive notifications if their memberships are active.
      const members = await tx.farmMember.findMany({
        where: {
          farmId: req.farmId,

          ...activeMembership(),

          AND: [{
            OR: [
              {
                role: {
                  in: ["OWNER", "MANAGER"],
                },
              },
              {
                userId: {
                  in: extraUsers,
                },
              },
            ],
          }],
        },

        select: {
          userId: true,
        },
      });

      // Persist notifications for users who are offline.
      if (members.length) {
        await tx.notification.createMany({
          data: members.map((member) => ({
            farmId: req.farmId,
            userId: member.userId,
            message: action,
          })),
        });
      }

      return members;
    });

    // Send refresh events without revealing financial
    // or other private farm data directly over sockets.
    for (const member of recipients) {
      req.app.get("io")
        ?.to(`user:${member.userId}`)
        .emit("farm:changed");
    }
  } catch (error) {
    // A notification failure should not cause a completed
    // financial or operational request to be repeated.
    console.error("Activity recording failed", error.name);
  }
}