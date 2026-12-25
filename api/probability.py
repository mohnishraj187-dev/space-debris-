"""Short encounter, independent Gaussian position errors at TCA, SI units."""
import json
import math
from http.server import BaseHTTPRequestHandler


def dot(a, b):
    return math.fsum(x*y for x, y in zip(a, b))


def cross(a, b):
    return [a[i-2]*b[i-1] - a[i-1]*b[i-2] for i in range(3)]


def vector(v):
    if not isinstance(v, list) or len(v) != 3 or not all(
        type(x) in (float, int) and math.isfinite(x) for x in v
    ):
        raise ValueError("Expected three finite numbers per vector or matrix row.")
    return v


def covariance(matrix):
    if not isinstance(matrix, list) or len(matrix) != 3:
        raise ValueError("Both 3×3 position covariances at TCA are required.")
    rows = [vector(row) for row in matrix]
    # Cholesky check before combining, so one good matrix cannot mask a bad one.
    lower = [[0.0]*3 for _ in range(3)]
    for i in range(3):
        for j in range(i+1):
            if rows[i][j] != rows[j][i]:
                raise ValueError("Covariance must be symmetric.")
            x = rows[i][j] - dot(lower[i], lower[j])
            if i == j:
                if x <= 0:
                    raise ValueError("Covariance must be positive definite.")
                lower[i][j] = math.sqrt(x)
            else:
                lower[i][j] = x / lower[j][j]
    return rows


def disk_probability(mx, my, sx, sy, radius):
    # Integrate along the narrower principal axis in standard deviations.
    # The other axis is integrated analytically over the disk chord.
    lo = max(-12., (-radius-mx)/sx)
    hi = min(12., (radius-mx)/sx)
    if lo >= hi:
        return 0.
    def integrand(z):
        x = mx + sx*z
        h = math.sqrt(max(0., (radius-x)*(radius+x)))
        a, b = (abs(my)-h)/(sy*math.sqrt(2)), (abs(my)+h)/(sy*math.sqrt(2))
        mass = (math.erfc(a)-math.erfc(b) if a > 0 else math.erf(b)-math.erf(a))/2
        return math.exp(-z*z/2)*mass/math.sqrt(2*math.pi)

    def refine(a, b, fa, fm, fb, tol, depth):
        c = (a+b)/2
        fl, fr = density((a+c)/2), density((c+b)/2)
        coarse = (b-a)*(fa+4*fm+fb)/6
        fine = (b-a)*(fa+4*fl+2*fm+4*fr+fb)/12
        if abs(fine-coarse) <= 15*tol:
            return fine + (fine-coarse)/15
        if depth == 0:
            raise ValueError("Quadrature did not converge.")
        return (refine(a,c,fa,fl,fm,tol/2,depth-1) +
                refine(c,b,fm,fr,fb,tol/2,depth-1))

    # Split at the chord transition and normal-density peak.
    edge = math.sqrt(max(0., radius**2-my**2))
    knots = [0., -mx/sx] + [(x-mx)/sx for x in (-edge, edge)]
    knots += list(range(-11,12))
    points = sorted({lo, hi, *(z for z in knots if lo < z < hi)})
    total = 0.
    for a,b in zip(points,points[1:]):
        if b-a < 1e-14:
            continue
        # Cosine substitution removes the square-root endpoint singularities.
        def density(t):
            z = a + (b-a)*math.sin(t/2)**2
            return integrand(z)*(b-a)*math.sin(t)/2
        total += refine(0., math.pi, 0., density(math.pi/2), 0., 1e-12, 24)
    if not 0 <= total <= 1+1e-10:
        raise ValueError("Unstable integral.")
    return min(total,1.)


def calculate(data):
    if not isinstance(data, dict):
        raise ValueError("Expected a JSON object.")
    r = vector(data.get("relative_position_m"))
    v = vector(data.get("relative_velocity_mps"))
    radius = data.get("combined_radius_m")
    if type(radius) not in (float,int) or not math.isfinite(radius) or radius <= 0:
        raise ValueError("Enter a positive combined hard-body radius in metres.")
    speed = math.hypot(*v)
    if not speed:
        raise ValueError("Zero relative speed has no encounter plane.")
    normal = [x/speed for x in v]
    if abs(dot(r,normal)) > max(0.01, speed*0.002):
        raise ValueError("Supply relative position and velocity at closest approach.")
    p,q = (covariance(data.get(k)) for k in ("primary_m2","secondary_m2"))
    axis = min(([1,0,0],[0,1,0],[0,0,1]), key=lambda e: abs(dot(normal,e)))
    u = cross(normal,axis)
    length = math.hypot(*u)
    u = [x/length for x in u]
    w = cross(normal,u)
    def projected(a,b):
        return sum(dot(a,[dot(row,b) for row in matrix]) for matrix in (p,q))
    aa,ab,bb = projected(u,u), projected(u,w), projected(w,w)
    angle = math.atan2(2*ab, aa-bb)/2
    c,s = math.cos(angle),math.sin(angle)
    narrow = [c*y-s*x for x,y in zip(u,w)]
    wide = [c*x+s*y for x,y in zip(u,w)]
    small,large = projected(narrow,narrow),projected(wide,wide)
    if not 0 < small <= large*(1+1e-10) or small < 1e-12*large or not math.isfinite(large):
        raise ValueError("Ill-conditioned encounter covariance.")
    sigmas = [math.sqrt(small),math.sqrt(large)]
    pc = disk_probability(dot(r,narrow),dot(r,wide),*sigmas,radius)
    return {"pc": pc if pc >= 1e-9 else None, "below_floor": pc < 1e-9,
            "principal_sigma_m": sigmas, "reporting_floor": 1e-9}


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length",0))
            if not 0 < size <= 8192:
                raise ValueError("Expected up to 8192 bytes of JSON.")
            result = calculate(json.loads(self.rfile.read(size)))
            body = json.dumps(result,allow_nan=False)
            status = 200
        except (ValueError, ArithmeticError, RecursionError) as exc:
            body = json.dumps({"error":str(exc)})
            status = 400
        self.send_response(status)
        self.send_header("Content-Type","application/json")
        self.end_headers()
        self.wfile.write(body.encode())
