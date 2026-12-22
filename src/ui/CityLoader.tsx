import mark from "../mark.svg?inline";

export function CityLoader() {
  return (
    <div className="starting" role="status">
      <img src={mark} alt="" />
      Building city…
    </div>
  );
}
