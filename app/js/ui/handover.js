// Changes the screen on show: the new screen is in place at once and fades
// in as one piece (css/base.css), so nothing waits for an animation and a tap
// during one lands on the new screen.

export function changeScreen(app, next) {
  app.replaceChildren(next);
  next.classList.add("fades-in");
  next.addEventListener("animationend", (event) => {
    if (event.target === next) next.classList.remove("fades-in");
  });
}
