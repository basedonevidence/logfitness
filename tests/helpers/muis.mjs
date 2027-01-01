// Een muis voor de browsertesten (28/12/2026): indrukken op één plek, slepen, en op een andere plek loslaten. De browser stuurt
// de klik dan naar wat beide plekken omvat, en dat is bij een blad de achtergrond.
export const midden=async plek=>{const vak=await plek.boundingBox();return {x:vak.x+vak.width/2,y:vak.y+vak.height/2};};
export async function sleep(page,van,naar){
 await page.mouse.move(van.x,van.y);await page.mouse.down();await page.mouse.move(naar.x,naar.y,{steps:5});await page.mouse.up();
}
