import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page-heading">
      <h1>Page not found</h1>
      <p className="lead">The page you requested does not exist.</p>
      <Link className="text-link" href="/">
        Return to the overview
      </Link>
    </div>
  );
}
