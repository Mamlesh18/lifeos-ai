import { docRoutes } from "@/lib/docStore";

const routes = docRoutes("diet_goals", /^goals$/);

export const GET = routes.GET;
export const PUT = routes.PUT;
