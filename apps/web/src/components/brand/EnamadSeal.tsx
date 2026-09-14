/** eNamad trust seal — markup kept close to enamad’s official snippet. */
export function EnamadSeal({ className }: { className?: string }) {
  return (
    <div
      className={className}
      style={{ display: 'flex', justifyContent: 'center', marginTop: 18, marginBottom: 8 }}
      dangerouslySetInnerHTML={{
        __html:
          "<a referrerpolicy='origin' target='_blank' href='https://trustseal.enamad.ir/?id=7538087&Code=Lkk6I7mucTrdKGECU9dSc2fQymH2SU78'><img referrerpolicy='origin' src='https://trustseal.enamad.ir/logo.aspx?id=7538087&Code=Lkk6I7mucTrdKGECU9dSc2fQymH2SU78' alt='' style='cursor:pointer' code='Lkk6I7mucTrdKGECU9dSc2fQymH2SU78'></a>",
      }}
    />
  );
}
