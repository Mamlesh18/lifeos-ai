import { DATE_KEY, docRoutes } from "@/lib/docStore";

const routes = docRoutes("diet_days", DATE_KEY);

export const GET = routes.GET;
export const PUT = routes.PUT;
