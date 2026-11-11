import { Container } from "@/components/ui/Container";

export const metadata = {
  title: "About Us | Uma Enterprises",
  description: "Learn more about Uma Enterprises, our mission, values, and dedication to quality.",
};

export default function AboutPage() {
  return (
    <div className="bg-muted/20 min-h-screen">
      {/* Hero Section */}
      <section className="section-padding bg-surface border-b border-border">
        <Container size="default">
          <div className="max-w-3xl mx-auto text-center space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-foreground/5 border border-foreground/10 rounded-full text-xs font-medium tracking-widest uppercase text-foreground/80 mb-2">
              Corporate Heritage & Quality
            </div>
            <h1 className="font-brand text-4xl md:text-5xl font-bold tracking-tight text-foreground">
              About Uma Enterprises
            </h1>
            <p className="text-muted-foreground text-lg leading-relaxed font-light">
              We are dedicated to delivering premium essentials, refined home decor, and trusted personal care products crafted for reliability, aesthetics, and lasting value.
            </p>
          </div>
        </Container>
      </section>

      {/* Brand Story & Mission Section */}
      <section className="section-padding">
        <Container size="default">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-12 items-center">
            <div className="relative aspect-[4/5] bg-surface border border-border rounded-lg overflow-hidden flex flex-col items-center justify-center p-8 text-center shadow-sm">
              <span className="flex h-16 w-16 items-center justify-center rounded-sm bg-foreground text-background font-brand font-bold text-2xl tracking-wider mb-4 shadow-md">
                UE
              </span>
              <h3 className="font-brand text-2xl font-bold uppercase tracking-wider text-foreground">
                Uma Enterprises
              </h3>
              <p className="text-xs font-sans tracking-[0.25em] uppercase text-muted-foreground mt-1 mb-6">
                Excellence in Commerce
              </p>
              <div className="w-12 h-px bg-border mb-6" />
              <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
                Committed to reliable sourcing, transparent business integrity, and uncompromising product quality across every category.
              </p>
            </div>
            <div className="space-y-6">
              <div className="inline-block text-xs uppercase tracking-[0.2em] font-semibold text-muted-foreground">
                Our Purpose
              </div>
              <h2 className="font-brand text-3xl font-bold text-foreground">
                Built on Trust, Crafted for Living
              </h2>
              <p className="text-muted-foreground leading-relaxed">
                At Uma Enterprises, our mission is straightforward: to connect customers with thoughtfully designed, durable, and superior-quality products that enrich everyday life. From handcrafted decor to daily personal care, every offering undergoes rigorous quality verification.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                We believe in long-term relationships built on reliability, fair pricing, and outstanding service. Whether you are furnishing a living space or sourcing essentials for modern wellness, Uma Enterprises is your dependable partner.
              </p>
            </div>
          </div>
        </Container>
      </section>
      
      {/* Values Section */}
      <section className="section-padding bg-surface border-t border-border">
        <Container size="default">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="inline-block text-xs uppercase tracking-[0.2em] font-semibold text-muted-foreground mb-2">
              Guiding Principles
            </div>
            <h2 className="font-brand text-3xl font-bold text-foreground">Our Core Values</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-8 bg-background border border-border rounded-lg shadow-xs space-y-3 text-center md:text-left">
              <div className="w-10 h-10 rounded-sm bg-foreground/5 flex items-center justify-center text-foreground font-semibold text-sm mx-auto md:mx-0">
                01
              </div>
              <h3 className="font-medium text-lg text-foreground">Dependable Quality</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Every product is inspected to meet strict standards for durability, materials safety, and performance.
              </p>
            </div>
            <div className="p-8 bg-background border border-border rounded-lg shadow-xs space-y-3 text-center md:text-left">
              <div className="w-10 h-10 rounded-sm bg-foreground/5 flex items-center justify-center text-foreground font-semibold text-sm mx-auto md:mx-0">
                02
              </div>
              <h3 className="font-medium text-lg text-foreground">Ethical Sourcing</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                We partner with reputable suppliers and artisans who uphold ethical labor and sustainable manufacturing practices.
              </p>
            </div>
            <div className="p-8 bg-background border border-border rounded-lg shadow-xs space-y-3 text-center md:text-left">
              <div className="w-10 h-10 rounded-sm bg-foreground/5 flex items-center justify-center text-foreground font-semibold text-sm mx-auto md:mx-0">
                03
              </div>
              <h3 className="font-medium text-lg text-foreground">Customer Commitment</h3>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Transparent communication, swift fulfillment, and dedicated after-sales support define our business standard.
              </p>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
