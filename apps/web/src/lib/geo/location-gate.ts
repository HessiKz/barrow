export function shouldAskLocation(pathname: string): boolean {
  return (pathname || '').startsWith('/courier');
}
