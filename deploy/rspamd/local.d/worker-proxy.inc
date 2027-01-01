bind_socket = "0.0.0.0:11332";
milter = yes;
# The proxy's static action is diagnostic only. milter_headers sets X-Spam
# from the same final verdict that Sieve uses.
spam_header = "X-Rspamd-Add-Header";
timeout = 10s;

upstream "local" {
  default = yes;
  self_scan = yes;
}
