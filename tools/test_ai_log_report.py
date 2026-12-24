"""python3 -m unittest tools/test_ai_log_report.py"""
import ipaddress, json, os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ai_log_report as r

PERSON = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
GPT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot"


def line(ip="192.0.2.1", at="10:00:00", url="/a/", status=200, ref="-", ua=PERSON, method="GET"):
    return f'{ip} - - [24/Dec/2026:{at} +0000] "{method} {url} HTTP/2.0" {status} 512 "{ref}" "{ua}"'


class Report(unittest.TestCase):
    def n(self, *lines, **kw):
        return r.analyse(lines, **kw)

    def test_shared_vectors(self):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "test-vectors.json"), encoding="utf-8") as f:
            cases = json.load(f)["cases"]
        for case in cases:
            q, want = case["request"], case["expect"]
            got = self.n(line(url=q["url"], status=q["status"], ref=q["referrer"] or "-", ua=q["user_agent"], method=q["method"]))
            counted = [{"system": s, "role": role} for s, roles in got["systems"].items() for role, n in roles.items() if n]
            with self.subTest(case["name"]):
                self.assertEqual(counted, [want] if want else [])

    def test_roles_are_separate(self):
        s = self.n(line(ua=GPT), line(ua="OAI-SearchBot/1.3"), line(ua="GPTBot/1.4"), line(ref="https://chatgpt.com/"))
        self.assertEqual(s["systems"]["ChatGPT"], {"answer": 1, "people": 1, "search": 1, "train": 1})

    def test_utm_source_without_referrer(self):
        self.assertEqual(self.n(line(url="/a/?utm_source=chatgpt.com"))["landing_pages"], [("/a/", 1)])

    def test_host_is_matched_whole(self):
        self.assertEqual(self.n(line(ref="https://thankyou.com/"), line(ref="https://notchatgpt.com/"))["systems"], {})
        self.assertIn("Perplexity", self.n(line(ref="https://www.perplexity.ai/search"))["systems"])

    def test_bot_with_ai_referrer_is_not_a_person(self):
        self.assertEqual(self.n(line(ref="https://chatgpt.com/", ua="python-requests/2.32"))["systems"], {})
        self.assertEqual(self.n(line(ref="https://chatgpt.com/", ua="-"))["systems"], {})

    def test_repeat_within_five_minutes_is_one(self):
        s = self.n(line(ua=GPT), line(ua=GPT, at="10:04:59"), line(ua=GPT, at="10:05:00"))
        self.assertEqual(s["systems"]["ChatGPT"]["answer"], 2)

    def test_errors_images_and_posts_do_not_count(self):
        s = self.n(line(ua=GPT, status=404), line(ua=GPT, status=500), line(ua=GPT, url="/x.jpg?v=1"), line(ua=GPT, method="POST"))
        self.assertEqual(s["systems"], {})

    def test_fake_agent_is_dropped(self):
        nets = {"ChatGPT-User": [ipaddress.ip_network("192.0.2.0/24")]}
        s = self.n(line(ua=GPT), line(ip="198.51.100.9", ua=GPT, url="/b/"), ip_lists=nets)
        self.assertEqual((s["systems"]["ChatGPT"]["answer"], s["failed_ip_check"], s["reached"]), (1, 1, {"/a/"}))

    def test_unreadable_lines_are_reported(self):
        self.assertEqual(self.n("garbage", "", line())["unreadable_lines"], 1)

    def test_vhost_prefix_and_escaped_quotes(self):
        s = self.n("example.com:443 " + line(ua=GPT), line(ua=GPT + ' \\"x\\"', url="/q/"))
        self.assertEqual(s["systems"]["ChatGPT"]["answer"], 2)


if __name__ == "__main__":
    unittest.main()
