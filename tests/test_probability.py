import math
import unittest
from api.probability import calculate


def case():
    return dict(relative_position_m=[0,0,0], relative_velocity_mps=[0,0,8000],
                primary_m2=[[50,0,0],[0,50,0],[0,0,50]],
                secondary_m2=[[50,0,0],[0,50,0],[0,0,50]], combined_radius_m=10)


class Probability(unittest.TestCase):
    def test_centered(self):
        self.assertAlmostEqual(calculate(case())['pc'], 1-math.exp(-0.5), places=11)

    def test_displaced(self):
        # Noncentral chi-square CDF at 1 via independent Poisson mixture.
        d = case()
        d['relative_position_m'] = [12,16,0]
        cdf = sum(math.exp(-2)*2**k/math.factorial(k) *
                  (1-math.exp(-.5)*sum(.5**j/math.factorial(j) for j in range(k+1)))
                  for k in range(32))
        self.assertAlmostEqual(calculate(d)['pc'],cdf,places=11)

    def test_rotated_correlated(self):
        d = case()
        d['relative_position_m'] = [13,2,0]
        d['primary_m2'] = d['secondary_m2'] = [[8,0,0],[0,12.5,0],[0,0,1]]
        expected = calculate(d)['pc']
        # Orthogonal rotation by 45 degrees, then permute axes.
        d['relative_position_m'] = [0,11/math.sqrt(2),15/math.sqrt(2)]
        d['relative_velocity_mps'] = [-8000,0,0]
        d['primary_m2'] = d['secondary_m2'] = [[500,0,0],[0,10.25,-2.25],[0,-2.25,10.25]]
        self.assertAlmostEqual(calculate(d)['pc'],expected,places=11)

    def test_floor(self):
        self.assertIsNone(calculate(dict(case(),relative_position_m=[500,0,0]))['pc'])

    def test_invalid(self):
        for field,value in [('primary_m2',None),('combined_radius_m',-1),
                            ('secondary_m2',[[1,2,0],[2,1,0],[0,0,1]]),
                            ('primary_m2',[[1,0,1],[0,1,0],[0,0,1]]),
                            ('relative_velocity_mps',[0,0,0]),
                            ('relative_position_m',[0,0,100])]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                calculate(dict(case(), **{field:value}))

    def test_nasa_cara_hubble(self):
        from api.probability import historical_case
        data = historical_case()
        self.assertEqual(round(math.hypot(*data['relative_position_m'])), 12303)
        self.assertAlmostEqual(calculate(data)['pc'], 1.862e-5, delta=5e-9)
