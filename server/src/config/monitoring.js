import "dotenv/config";

import * as Sentry from "@sentry/node";

// Monitoring is optional during local development.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,

    // Do not automatically attach identifiable user data.
    sendDefaultPii: false,

    // Remove potentially sensitive request information.
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.extra;
      delete event.breadcrumbs;

      return event;
    },
  });
}

export { Sentry };