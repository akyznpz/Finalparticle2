// 사용자가 제공한 particle-life 규칙 함수.
// 자석끼리의 인력/척력 계산에 그대로 사용한다.
function rule(aPs, bPs, g) {
  for (let i=0; i<aPs.length; i++) {
    for (let j=0; j<bPs.length; j++) {
      let d = p5.Vector.dist(aPs[i].pos, bPs[j].pos);
      if (d > 0.2 && d < 90) {
        let force = p5.Vector.sub(aPs[i].pos, bPs[j].pos);
        force.mult(g);
        force.div(d*d);
        aPs[i].addForce(force);
      }
    }
  }
}
