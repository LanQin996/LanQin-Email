package app

import (
	"bytes"
	"fmt"
	"testing"
	"time"
)

func BenchmarkBuildMIMELargeAttachment(b *testing.B) {
	for _, size := range []int{1, 5, 10} {
		b.Run(fmt.Sprintf("%dMiB", size), func(b *testing.B) {
			data := bytes.Repeat([]byte{0, 1, 2, 255}, size*(1<<18))
			message := MIMEMessage{From: "sender@example.test", To: []string{"recipient@example.test"}, Subject: "synthetic", Text: "body", HTML: "<p>body</p>", Date: time.Now(), Attachments: []AttachmentInput{{Filename: "sample.bin", ContentType: "application/octet-stream", decodedContent: data, contentDecoded: true}}}
			b.ReportAllocs()
			b.SetBytes(int64(len(data)))
			for b.Loop() {
				if _, err := BuildMIME(message); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}
