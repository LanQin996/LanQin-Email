require ["fileinto", "mailbox"];

# Only accept the locally generated verdict. Postfix drops this field before
# invoking Rspamd. LMTP is internal only; never expose it to senders.
if header :matches "X-LanQin-Spam-Status" "Yes, score=*" {
  fileinto :create "Spam";
  stop;
}
