import { notFound } from "next/navigation";

/**
 * Target of the proxy rewrite for unknown /trips/:tripId URLs. Calling
 * notFound() while prerendering makes this a static 404 response, so unknown
 * trips get a real 404 status rather than a streamed soft 404.
 */
export default function TripNotFoundPage() {
  notFound();
}
